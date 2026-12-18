// Offline auto-categorization (learns from your own history) and a natural
// language quick-entry parser: "café 3,5 et taxi 8 hier", "+1200 salaire".
import type { AppData, Envelope } from './types';
import { addDays, normalizeText, parseISODate, toISODate, today } from './util';

const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'a', 'au', 'aux', 'pour', 'en', 'chez', 'avec', 'sur', 'l', 'd']);

/** Keyword hints mapped to words likely found in envelope names. */
const HINTS: Array<[RegExp, string[]]> = [
  [/\b(loyer|location|syndic|appartement|maison)\b/, ['loyer', 'logement']],
  [/\b(steg|sonede|electricite|eau|gaz|internet|ooredoo|orange|telecom|tt|wifi|facture|abonnement tel|recharge)\b/, ['facture', 'steg', 'telecom', 'internet']],
  [/\b(courses|supermarche|carrefour|monoprix|magasin general|aziza|geant|epicerie|pain|boulangerie|marche|legumes|fruits|viande|lait)\b/, ['courses', 'alimentation', 'aliment']],
  [/\b(taxi|bus|metro|train|louage|essence|carburant|gasoil|parking|peage|uber|bolt|indrive|voiture|garage|vidange)\b/, ['transport', 'carburant', 'voiture']],
  [/\b(pharmacie|medecin|docteur|dentiste|analyse|clinique|hopital|medicament|sante|mutuelle)\b/, ['sante', 'pharmacie']],
  [/\b(cafe|restaurant|resto|pizza|sandwich|fast food|kfc|mcdo|burger|the|jus|glace|patisserie|chapati|makloub)\b/, ['cafe', 'restaurant', 'resto', 'sortie']],
  [/\b(cinema|netflix|spotify|jeu|jeux|sortie|concert|loisir|sport|salle|gym|voyage|hotel|plage)\b/, ['loisir', 'abonnement', 'sortie']],
  [/\b(vetement|chaussure|zara|shopping|amazon|aliexpress|jumia|habits|parfum|cadeau)\b/, ['shopping', 'achat']],
  [/\b(epargne|urgence|placement|investissement)\b/, ['urgence', 'epargne', 'projet']],
  [/\b(ecole|scolarite|cours|formation|livre|universite|creche)\b/, ['education', 'ecole', 'enfant']],
];

const INCOME_WORDS = /\b(salaire|paie|prime|bonus|remboursement|rembourse|vente|revenu|freelance|loyer recu|cadeau recu|virement recu)\b/;

function tokens(s: string): string[] {
  return normalizeText(s)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
}

export interface Categorizer {
  suggest(desc: string): { envelopeId?: string; confidence: number };
}

/** Builds a token -> envelope frequency model from past transactions. */
export function buildCategorizer(data: AppData): Categorizer {
  const model = new Map<string, Map<string, number>>();
  const recent = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 1500);
  for (const t of recent) {
    if (t.type !== 'expense' || !t.envelopeId) continue;
    for (const w of tokens(t.desc)) {
      let m = model.get(w);
      if (!m) model.set(w, (m = new Map()));
      m.set(t.envelopeId, (m.get(t.envelopeId) || 0) + 1);
    }
  }
  const active = data.envelopes.filter((e) => !e.archived);
  const activeIds = new Set(active.map((e) => e.id));

  return {
    suggest(desc: string) {
      const ws = tokens(desc);
      if (!ws.length) return { confidence: 0 };
      // 1) learned history
      const score = new Map<string, number>();
      for (const w of ws) {
        const m = model.get(w);
        if (!m) continue;
        const total = [...m.values()].reduce((a, b) => a + b, 0);
        for (const [env, c] of m) if (activeIds.has(env)) score.set(env, (score.get(env) || 0) + c / total);
      }
      let best: string | undefined;
      let bestScore = 0;
      for (const [k, v] of score) if (v > bestScore) (best = k), (bestScore = v);
      if (best && bestScore >= 0.5) return { envelopeId: best, confidence: Math.min(1, bestScore / ws.length + 0.3) };
      // 2) keyword hints against envelope names
      const norm = normalizeText(desc);
      for (const [re, nameWords] of HINTS) {
        if (!re.test(norm)) continue;
        const env = matchEnvelopeByWords(active, nameWords);
        if (env) return { envelopeId: env.id, confidence: 0.55 };
      }
      // 3) direct mention of an envelope name
      for (const e of active) {
        const ew = tokens(e.name);
        if (ew.some((w) => w.length > 3 && ws.includes(w))) return { envelopeId: e.id, confidence: 0.5 };
      }
      return best ? { envelopeId: best, confidence: 0.3 } : { confidence: 0 };
    },
  };
}

function matchEnvelopeByWords(envs: Envelope[], words: string[]): Envelope | undefined {
  for (const w of words) {
    const e = envs.find((x) => normalizeText(x.name).includes(w));
    if (e) return e;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Natural-language quick entry
// ---------------------------------------------------------------------------

export interface ParsedEntry {
  type: 'expense' | 'income';
  amount: number;
  desc: string;
  date: string;
  envelopeId?: string;
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

function parseDateWords(text: string, ref: string): { date: string; rest: string } {
  let rest = ` ${text} `;
  let date = ref;
  const n = normalizeText(text);
  if (/\bavant hier\b/.test(n)) {
    date = addDays(ref, -2);
    rest = rest.replace(/avant[- ]hier/i, ' ');
  } else if (/\bhier\b/.test(n)) {
    date = addDays(ref, -1);
    rest = rest.replace(/\bhier\b/i, ' ');
  } else if (/\baujourd ?hui\b/.test(n)) {
    rest = rest.replace(/aujourd[’']?hui/i, ' ');
  } else {
    const dm = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (dm) {
      const y = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : Number(ref.slice(0, 4));
      const d = new Date(y, Number(dm[2]) - 1, Number(dm[1]));
      if (!isNaN(d.getTime())) date = toISODate(d);
      rest = rest.replace(dm[0], ' ');
    } else {
      for (let i = 0; i < 7; i++) {
        const re = new RegExp(`\\b${DAYS[i]}( dernier)?\\b`, 'i');
        if (re.test(n)) {
          const refDay = parseISODate(ref).getDay();
          let back = (refDay - i + 7) % 7;
          if (back === 0) back = 7;
          date = addDays(ref, -back);
          rest = rest.replace(re, ' ');
          break;
        }
      }
    }
  }
  return { date, rest: rest.trim() };
}

/** Parses free text into one or more entries. Returns [] if no amount is found. */
export function parseQuickText(text: string, data: AppData, ref = today()): ParsedEntry[] {
  const cat = buildCategorizer(data);
  // A date at the very start ("hier : café 3 et taxi 8") applies to every item;
  // otherwise each item carries its own date word.
  const lead = text.trim().match(/^(hier|avant[- ]hier|aujourd[’']?hui|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: dernier)?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b\s*:?/i);
  const globalDate = lead ? parseDateWords(lead[0], ref).date : ref;
  const body = lead ? text.trim().slice(lead[0].length) : text;
  // split on " et ", ";", newline, or ", " followed by a letter (keeps "3,500")
  const parts = body
    .split(/\s+et\s+|;|\n|,(?=\s*[A-Za-zÀ-ÿ+])/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: ParsedEntry[] = [];
  for (const raw of parts) {
    const own = parseDateWords(raw, globalDate);
    const date = own.date;
    const p = own.rest;
    const m = p.match(/([+-]?)\s*(\d+(?:[.,]\d{1,3})?)(?:\s*(?:dt|tnd|d|dinars?|€|eur|euros?|\$|usd|mad|dh))?\b/i);
    if (!m) continue;
    const amount = parseFloat(m[2].replace(',', '.'));
    if (!isFinite(amount) || amount <= 0) continue;
    let desc = p.replace(m[0], ' ').replace(/\s+/g, ' ').trim();
    desc = desc.replace(/^(pour|de|du|des|d'|le|la)\s+/i, '').trim();
    const isIncome = m[1] === '+' || INCOME_WORDS.test(normalizeText(desc));
    if (!desc) desc = isIncome ? 'Revenu' : 'Dépense';
    desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    const s = isIncome ? { envelopeId: undefined } : cat.suggest(desc);
    out.push({ type: isIncome ? 'income' : 'expense', amount, desc, date, envelopeId: s.envelopeId });
  }
  return out;
}
