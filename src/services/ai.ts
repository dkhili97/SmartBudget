// AI features. Every feature has a compact, token-efficient prompt built from
// pre-computed engine numbers (the model never has to do the math from raw data)
// and a local fallback when no Gemini key is configured.
import { buildCategorizer, parseQuickText, type ParsedEntry } from '../core/categorize';
import { GROUPS } from '../core/defaults';
import { accountBalances, computeMonth, goalProgress, monthHistory, netWorth, txOfMonth } from '../core/engine';
import { formatMoney, monthLabel } from '../core/format';
import { affordability, localInsights } from '../core/insights';
import type { AppData, MonthReview } from '../core/types';
import { isValidDate, normalizeText, today } from '../core/util';
import { updateSettings } from '../state/actions';
import { GeminiError, generate, listModels, pickDefaultModel, type GenerateOptions } from './gemini';

export function aiReady(d: AppData): boolean {
  return d.settings.ai.enabled && !!d.settings.ai.apiKey;
}

async function call<T>(d: AppData, o: Omit<GenerateOptions, 'key' | 'model'>): Promise<T> {
  const key = d.settings.ai.apiKey;
  const model = d.settings.ai.model || 'gemini-flash-latest';
  try {
    return await generate<T>({ ...o, key, model });
  } catch (e) {
    // Model retired or alias unavailable: pick the best available model once and retry.
    if (e instanceof GeminiError && e.code === 'other' && /not found|not supported|404/i.test(e.message)) {
      const models = await listModels(key);
      const next = pickDefaultModel(models);
      if (next && next !== model) {
        updateSettings({ ai: { model: next } });
        return generate<T>({ ...o, key, model: next });
      }
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Compact context
// ---------------------------------------------------------------------------

export function buildContext(d: AppData, ym: string): string {
  const cur = d.settings.currency;
  const f = (n: number) => formatMoney(n, cur);
  const m = computeMonth(d, ym);
  const lines: string[] = [];
  lines.push(`Date du jour: ${today()} | Mois analysé: ${monthLabel(ym)} (${m.phase === 'current' ? `jour ${m.dayIndex}/${m.dim}, ${m.daysLeft} jours restants` : m.phase})`);
  lines.push(`Devise: ${cur}. Prénom: ${d.settings.userName || 'non renseigné'}.`);
  lines.push(`Revenu du mois: ${f(m.base)} (prévu ${f(m.plannedIncome)}, reçu ${f(m.receivedIncome)}). Stratégie ${m.plan.ratios.needs}/${m.plan.ratios.wants}/${m.plan.ratios.savings} (besoins/envies/épargne).`);
  lines.push(`Alloué: ${f(m.allocated)} | Non réparti: ${f(m.toAllocate)} | Dépensé (hors épargne): ${f(m.consumption)} | Épargné: ${f(m.saved)} | Reste du mois: ${f(m.remaining)}`);
  if (m.safeToday !== null) lines.push(`Budget du jour conseillé: ${f(m.safeToday)} | Projection fin de mois (reste): ${f(m.projectedLeftover)} | Rythme: ${m.pace ? Math.round(m.pace * 100) + '% du prévu' : 'n/a'}`);
  if (m.health) lines.push(`Score santé: ${m.health.score}/100 (${m.health.label}).`);
  lines.push('');
  lines.push('ENVELOPPES (id | nom | groupe | budget | dépensé | disponible):');
  for (const r of m.envelopes) {
    if (r.env.archived) continue;
    lines.push(`${r.env.id} | ${r.env.name} | ${GROUPS[r.env.group].label} | ${f(r.budget)} | ${f(r.spent)} | ${f(r.available)}${r.status === 'over' ? ' DÉPASSÉ' : ''}`);
  }
  const bal = accountBalances(d);
  lines.push('');
  lines.push(`COMPTES (total ${f(netWorth(d, bal))}): ` + d.accounts.filter((a) => !a.archived).map((a) => `${a.name} ${f(bal.get(a.id) || 0)}`).join(' ; '));
  const goals = d.goals.filter((g) => !g.archived);
  if (goals.length) {
    lines.push('OBJECTIFS: ' + goals.map((g) => {
      const p = goalProgress(d, g);
      return `${g.name} ${f(p.saved)}/${f(g.target)}${g.deadline ? ` avant ${g.deadline}` : ''}${p.neededMonthly ? `, besoin ${f(p.neededMonthly)}/mois` : ''}`;
    }).join(' ; '));
  }
  if (m.bills.length) lines.push('ÉCHÉANCES: ' + m.bills.map((b) => `${b.rec.name} ${f(b.rec.amount)} le ${b.dueDate.slice(8)} (${b.status})`).join(' ; '));
  const hist = monthHistory(d, ym, 4).slice(0, 3).filter((h) => h.consumption > 0 || h.base > 0);
  if (hist.length) lines.push('3 MOIS PRÉCÉDENTS: ' + hist.map((h) => `${h.ym}: revenu ${f(h.base)}, dépensé ${f(h.consumption)}, épargné ${f(h.saved)}`).join(' ; '));
  const recent = [...txOfMonth(d, ym)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25);
  if (recent.length) {
    const envName = new Map(d.envelopes.map((e) => [e.id, e.name]));
    lines.push('DERNIÈRES OPÉRATIONS: ' + recent.map((t) => `${t.date.slice(5)} ${t.type === 'income' ? '+' : '-'}${t.amount} ${t.desc}${t.envelopeId ? ` [${envName.get(t.envelopeId)}]` : ''}`).join(' ; '));
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Assistant chat
// ---------------------------------------------------------------------------

export type AssistantAction =
  | { type: 'set_allocation'; title: string; envelopeId: string; amount: number }
  | { type: 'move_budget'; title: string; fromEnvelopeId: string; toEnvelopeId: string; amount: number }
  | { type: 'set_income'; title: string; amount: number }
  | { type: 'create_goal'; title: string; goalName: string; target: number; deadline?: string; monthly?: number }
  | { type: 'add_expense'; title: string; desc: string; amount: number; envelopeId?: string; date?: string };

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  actions?: AssistantAction[];
  local?: boolean;
}

const CHAT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    actions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['set_allocation', 'move_budget', 'set_income', 'create_goal', 'add_expense'] },
          title: { type: 'STRING' },
          envelopeId: { type: 'STRING' },
          fromEnvelopeId: { type: 'STRING' },
          toEnvelopeId: { type: 'STRING' },
          amount: { type: 'NUMBER' },
          goalName: { type: 'STRING' },
          target: { type: 'NUMBER' },
          deadline: { type: 'STRING' },
          monthly: { type: 'NUMBER' },
          desc: { type: 'STRING' },
          date: { type: 'STRING' },
        },
        required: ['type', 'title'],
      },
    },
  },
  required: ['reply'],
};

const CHAT_SYSTEM = `Tu es l'assistant budget de l'application SmartBudget. Tu parles français, tu tutoies avec bienveillance, tu es concret et bref (5 phrases max, listes courtes si utile).
Règles:
- Utilise uniquement les chiffres du CONTEXTE ci-dessous; ils sont déjà calculés, ne les invente jamais. Si une info manque, dis-le.
- Montants dans la devise du contexte.
- Si l'utilisateur demande une modification (réallouer, créer un objectif, ajouter une dépense, changer le revenu), propose 1 à 3 "actions" précises avec les vrais id d'enveloppe du contexte; il les validera lui-même. Sinon "actions" est vide.
- Pas de conseils d'investissement personnalisés sur des produits financiers précis.
- Format: texte simple, tu peux utiliser **gras** et des puces "- ".`;

export async function askAssistant(d: AppData, ym: string, history: ChatTurn[], question: string): Promise<ChatTurn> {
  if (!aiReady(d)) return localAssistant(d, ym, question);
  const contents: GenerateOptions['contents'] = [];
  for (const h of history.slice(-8)) contents.push({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: h.text }] });
  contents.push({ role: 'user', parts: [{ text: question }] });
  const res = await call<{ reply: string; actions?: any[] }>(d, {
    system: `${CHAT_SYSTEM}\n\nCONTEXTE:\n${buildContext(d, ym)}`,
    contents,
    schema: CHAT_SCHEMA,
    temperature: 0.5,
  });
  return { role: 'assistant', text: res.reply || '…', actions: validateActions(d, res.actions || []) };
}

function validateActions(d: AppData, raw: any[]): AssistantAction[] {
  const envIds = new Set(d.envelopes.filter((e) => !e.archived).map((e) => e.id));
  const out: AssistantAction[] = [];
  for (const a of raw.slice(0, 3)) {
    const amount = Number(a.amount);
    const title = String(a.title || '').slice(0, 120);
    switch (a.type) {
      case 'set_allocation':
        if (envIds.has(a.envelopeId) && amount >= 0) out.push({ type: 'set_allocation', title, envelopeId: a.envelopeId, amount });
        break;
      case 'move_budget':
        if (envIds.has(a.fromEnvelopeId) && envIds.has(a.toEnvelopeId) && a.fromEnvelopeId !== a.toEnvelopeId && amount > 0)
          out.push({ type: 'move_budget', title, fromEnvelopeId: a.fromEnvelopeId, toEnvelopeId: a.toEnvelopeId, amount });
        break;
      case 'set_income':
        if (amount > 0) out.push({ type: 'set_income', title, amount });
        break;
      case 'create_goal':
        if (a.goalName && Number(a.target) > 0)
          out.push({ type: 'create_goal', title, goalName: String(a.goalName), target: Number(a.target), deadline: isValidDate(a.deadline) ? a.deadline : undefined, monthly: Number(a.monthly) || undefined });
        break;
      case 'add_expense':
        if (amount > 0 && a.desc)
          out.push({ type: 'add_expense', title, desc: String(a.desc), amount, envelopeId: envIds.has(a.envelopeId) ? a.envelopeId : undefined, date: isValidDate(a.date) ? a.date : undefined });
        break;
    }
  }
  return out;
}

/** Offline assistant: answers the most common questions from the engine. */
export function localAssistant(d: AppData, ym: string, question: string): ChatTurn {
  const cur = d.settings.currency;
  const f = (n: number) => formatMoney(n, cur);
  const q = normalizeText(question);
  const m = computeMonth(d, ym);
  const amountMatch = question.match(/(\d+(?:[.,]\d+)?)/);
  const amount = amountMatch ? parseFloat(amountMatch[1].replace(',', '.')) : null;

  if (amount && /(acheter|permettre|puis je|je peux|depenser|achat|offrir)/.test(q)) {
    const cat = buildCategorizer(d).suggest(question);
    const a = affordability(d, ym, amount, cat.envelopeId);
    const env = cat.envelopeId ? d.envelopes.find((e) => e.id === cat.envelopeId) : undefined;
    const head = a.verdict === 'yes' ? '✅ **Oui, c’est raisonnable.**' : a.verdict === 'tight' ? '⚠️ **C’est possible, mais serré.**' : '❌ **Mieux vaut attendre.**';
    const lines = [head, `- Marge flexible du mois : ${f(a.flexibleLeft)}`];
    if (env && a.fromEnvelope !== undefined) lines.push(`- Enveloppe ${env.icon} ${env.name} : ${f(a.fromEnvelope)} disponibles`);
    if (a.safeToday !== null) lines.push(`- Budget du jour : ${f(a.safeToday)} sur ${a.daysLeft} jours`);
    if (a.verdict !== 'yes') lines.push('Astuce : déplacez du budget depuis une enveloppe d’envies moins utilisée.');
    return { role: 'assistant', text: lines.join('\n'), local: true };
  }

  if (/(reste|combien|solde|jour|semaine)/.test(q)) {
    const lines = [`**${monthLabel(ym)}**`, `- Reste du mois : ${f(m.remaining)}`, `- Marge flexible : ${f(m.flexibleLeft)}`];
    if (m.safeToday !== null) lines.push(`- À dépenser aujourd’hui : **${f(m.safeToday)}** (${m.daysLeft} jours restants)`);
    if (m.unpaidBills > 0) lines.push(`- Échéances à venir : ${f(m.unpaidBills)}`);
    return { role: 'assistant', text: lines.join('\n'), local: true };
  }

  if (/(ou va|depense le plus|top|categorie|poste)/.test(q)) {
    const top = [...m.envelopes].filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent).slice(0, 4);
    if (!top.length) return { role: 'assistant', text: 'Aucune dépense enregistrée ce mois-ci pour l’instant.', local: true };
    return {
      role: 'assistant',
      text: ['**Vos plus grosses enveloppes ce mois-ci :**', ...top.map((r) => `- ${r.env.icon} ${r.env.name} : ${f(r.spent)} (${Math.round(r.pct * 100)} % du budget)`)].join('\n'),
      local: true,
    };
  }

  const ins = localInsights(d, ym, f).slice(0, 4);
  const lines = ins.length ? ['**Points importants :**', ...ins.map((i) => `- ${i.title} — ${i.body}`)] : ['Tout est calme ce mois-ci 👍'];
  lines.push('', '_Mode hors-ligne. Ajoutez une clé Gemini (Réglages › IA) pour des réponses libres._');
  return { role: 'assistant', text: lines.join('\n'), local: true };
}

// ---------------------------------------------------------------------------
// Natural-language entry & receipt scanning
// ---------------------------------------------------------------------------

const ENTRY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['expense', 'income'] },
          amount: { type: 'NUMBER' },
          desc: { type: 'STRING' },
          date: { type: 'STRING' },
          envelopeId: { type: 'STRING' },
        },
        required: ['type', 'amount', 'desc', 'date'],
      },
    },
  },
  required: ['items'],
};

function envList(d: AppData): string {
  return d.envelopes.filter((e) => !e.archived).map((e) => `${e.id}=${e.name}`).join('; ');
}

/** Local parser first (free, instant); AI only if the local parser finds nothing. */
export async function parseEntries(d: AppData, text: string, preferAi = false): Promise<{ entries: ParsedEntry[]; usedAi: boolean }> {
  const local = parseQuickText(text, d);
  if ((local.length && !preferAi) || !aiReady(d)) return { entries: local, usedAi: false };
  const res = await call<{ items: ParsedEntry[] }>(d, {
    system: `Extrais les opérations financières du texte (français/arabe tunisien/anglais). Date du jour ${today()}. Dates au format YYYY-MM-DD. Montants positifs. type=income pour salaire, remboursement, vente. envelopeId choisi parmi: ${envList(d)}. Pas d'opération inventée.`,
    contents: [{ role: 'user', parts: [{ text }] }],
    schema: ENTRY_SCHEMA,
    temperature: 0.1,
    maxOutputTokens: 1024,
  });
  const ids = new Set(d.envelopes.map((e) => e.id));
  const entries = (res.items || [])
    .filter((i) => Number(i.amount) > 0)
    .map((i) => ({
      type: i.type === 'income' ? ('income' as const) : ('expense' as const),
      amount: Number(i.amount),
      desc: String(i.desc || 'Dépense').slice(0, 80),
      date: isValidDate(i.date) ? i.date : today(),
      envelopeId: i.type === 'income' ? undefined : ids.has(i.envelopeId || '') ? i.envelopeId : undefined,
    }));
  return { entries: entries.length ? entries : local, usedAi: true };
}

export interface ReceiptResult {
  merchant: string;
  total: number;
  date: string;
  envelopeId?: string;
  note?: string;
}

export async function scanReceipt(d: AppData, image: { base64: string; mime: string }): Promise<ReceiptResult> {
  const res = await call<ReceiptResult>(d, {
    system: `Tu lis des tickets de caisse et factures (Tunisie et ailleurs). Renvoie le commerçant, le TOTAL payé (pas un sous-total), la date (YYYY-MM-DD, sinon ${today()}), l'enveloppe la plus adaptée parmi: ${envList(d)}, et une note courte listant 1 à 3 articles principaux. Devise attendue: ${d.settings.currency} (attention: en TND les millimes ont 3 décimales, ex 12,350).`,
    contents: [
      {
        role: 'user',
        parts: [{ inline_data: { mime_type: image.mime, data: image.base64 } }, { text: 'Analyse ce ticket.' }],
      },
    ],
    schema: {
      type: 'OBJECT',
      properties: {
        merchant: { type: 'STRING' },
        total: { type: 'NUMBER' },
        date: { type: 'STRING' },
        envelopeId: { type: 'STRING' },
        note: { type: 'STRING' },
      },
      required: ['merchant', 'total', 'date'],
    },
    temperature: 0.1,
    maxOutputTokens: 512,
  });
  if (!(Number(res.total) > 0)) throw new GeminiError('Total introuvable sur ce ticket.', 'parse');
  return {
    merchant: String(res.merchant || 'Ticket').slice(0, 60),
    total: Number(res.total),
    date: isValidDate(res.date) ? res.date : today(),
    envelopeId: d.envelopes.some((e) => e.id === res.envelopeId) ? res.envelopeId : undefined,
    note: res.note ? String(res.note).slice(0, 200) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Monthly review (cached per data fingerprint to save tokens)
// ---------------------------------------------------------------------------

export function reviewFingerprint(d: AppData, ym: string): string {
  const m = computeMonth(d, ym);
  return `${ym}|${m.txCount}|${Math.round(m.consumption)}|${Math.round(m.allocated)}|${Math.round(m.base)}`;
}

export async function monthReview(d: AppData, ym: string): Promise<MonthReview> {
  return call<MonthReview>(d, {
    system: `Tu es un coach budgétaire. À partir du CONTEXTE (chiffres déjà calculés), rédige un bilan du mois en français, tutoiement, ton positif et franc. headline: 1 phrase (max 12 mots). summary: 2 phrases. wins: 1-3 points forts. watch: 1-3 points de vigilance. tips: 2-3 actions concrètes et chiffrées pour le reste du mois ou le mois prochain. N'invente aucun chiffre.\n\nCONTEXTE:\n${buildContext(d, ym)}`,
    contents: [{ role: 'user', parts: [{ text: 'Fais le bilan.' }] }],
    schema: {
      type: 'OBJECT',
      properties: {
        headline: { type: 'STRING' },
        summary: { type: 'STRING' },
        wins: { type: 'ARRAY', items: { type: 'STRING' } },
        watch: { type: 'ARRAY', items: { type: 'STRING' } },
        tips: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['headline', 'summary', 'wins', 'watch', 'tips'],
    },
    temperature: 0.6,
    maxOutputTokens: 1200,
  });
}
