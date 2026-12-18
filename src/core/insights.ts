// Local, offline insight engine. Produces short, actionable observations
// without any AI call. The AI layer can build on top of these.
import { billsForMonth, computeMonth, goalProgress, monthHistory, txOfMonth } from './engine';
import type { AppData } from './types';
import { addMonths, normalizeText, round } from './util';

export type InsightTone = 'good' | 'info' | 'warn' | 'bad';

export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  body: string;
  action?: { kind: 'open-envelope' | 'open-budget' | 'add-recurring' | 'open-goal' | 'pay-bill'; ref?: string; label: string; payload?: any };
  weight: number; // higher = more important
}

export function localInsights(data: AppData, ym: string, fmt: (n: number) => string): Insight[] {
  const m = computeMonth(data, ym);
  const out: Insight[] = [];

  if (m.base <= 0) {
    out.push({
      id: 'no-income',
      tone: 'info',
      title: 'Indiquez votre revenu du mois',
      body: 'Sans revenu prévu, impossible de calculer vos enveloppes et votre budget du jour.',
      action: { kind: 'open-budget', label: 'Définir le revenu' },
      weight: 100,
    });
  } else if (m.toAllocate > 0.5 && m.phase !== 'past') {
    out.push({
      id: 'to-allocate',
      tone: 'info',
      title: `${fmt(m.toAllocate)} sans enveloppe`,
      body: 'Donnez un rôle à chaque dinar : placez ce reste en épargne ou dans une enveloppe.',
      action: { kind: 'open-budget', label: 'Répartir' },
      weight: 60,
    });
  } else if (m.toAllocate < -0.5) {
    out.push({
      id: 'over-allocated',
      tone: 'warn',
      title: `Budget dépassé de ${fmt(-m.toAllocate)}`,
      body: 'Vos enveloppes dépassent le revenu du mois. Réduisez une enveloppe d’envies.',
      action: { kind: 'open-budget', label: 'Ajuster' },
      weight: 85,
    });
  }

  const paidBillEnvelopes = new Set(m.bills.filter((b) => b.status === 'paid' && b.rec.envelopeId).map((b) => b.rec.envelopeId));
  for (const r of m.envelopes) {
    if (r.env.group === 'savings') continue;
    if (r.status === 'warn' && paidBillEnvelopes.has(r.env.id)) continue; // e.g. rent paid: fully used is expected
    if (r.status === 'over') {
      out.push({
        id: `over-${r.env.id}`,
        tone: 'bad',
        title: `${r.env.icon} ${r.env.name} dépassé`,
        body: `${fmt(-r.available)} au-delà du budget. Couvrez-le depuis une autre enveloppe pour rester à l’équilibre.`,
        action: { kind: 'open-envelope', ref: r.env.id, label: 'Couvrir' },
        weight: 90 + Math.min(9, -r.available / 10),
      });
    } else if (r.status === 'warn' && m.phase === 'current') {
      out.push({
        id: `warn-${r.env.id}`,
        tone: 'warn',
        title: `${r.env.icon} ${r.env.name} : ${Math.round(r.pct * 100)} % utilisé`,
        body: `Il reste ${fmt(r.available)} pour ${m.daysLeft} jour${m.daysLeft > 1 ? 's' : ''}.`,
        action: { kind: 'open-envelope', ref: r.env.id, label: 'Voir' },
        weight: 70,
      });
    }
  }

  if (m.phase === 'current' && m.pace !== null && m.dayIndex >= 5) {
    if (m.pace > 1.15) {
      out.push({
        id: 'pace-fast',
        tone: 'warn',
        title: 'Rythme de dépense trop rapide',
        body: `Vous avez dépensé ${Math.round((m.pace - 1) * 100)} % de plus que prévu à ce stade du mois. Projection : ${fmt(m.projectedLeftover)} en fin de mois.`,
        weight: 75,
      });
    } else if (m.pace < 0.85 && m.consumption > 0) {
      out.push({
        id: 'pace-good',
        tone: 'good',
        title: 'Vous êtes en avance sur le budget',
        body: `${Math.round((1 - m.pace) * 100)} % sous le rythme prévu. Pensez à mettre le surplus de côté.`,
        weight: 30,
      });
    }
  }

  // Bills
  for (const b of billsForMonth(data, ym)) {
    if (b.rec.type !== 'expense') continue;
    if (b.status === 'overdue') {
      out.push({
        id: `bill-${b.rec.id}`,
        tone: 'bad',
        title: `Facture en retard : ${b.rec.name}`,
        body: `${fmt(b.rec.amount)} prévue le ${b.dueDate.slice(8)}. Marquez-la payée si c’est fait.`,
        action: { kind: 'pay-bill', ref: b.rec.id, label: 'Marquer payée' },
        weight: 88,
      });
    } else if (b.status === 'due-soon') {
      out.push({
        id: `bill-${b.rec.id}`,
        tone: 'info',
        title: `Bientôt : ${b.rec.name}`,
        body: `${fmt(b.rec.amount)} le ${b.dueDate.slice(8)}.`,
        action: { kind: 'pay-bill', ref: b.rec.id, label: 'Payer' },
        weight: 55,
      });
    }
  }

  // Spending trend vs previous 3 months per envelope
  const hist = monthHistory(data, ym, 4);
  const prev = hist.slice(0, 3).filter((h) => h.consumption > 0 || h.saved > 0);
  if (prev.length >= 2 && m.phase !== 'future') {
    const share = m.phase === 'current' ? m.dayIndex / m.dim : 1;
    for (const e of data.envelopes) {
      if (e.group === 'savings' || e.archived) continue;
      const avg = prev.reduce((s, h) => s + (h.byEnvelope.get(e.id) || 0), 0) / prev.length;
      const now = hist[3].byEnvelope.get(e.id) || 0;
      if (avg >= 20 && share >= 0.4 && now > avg * 1.3 * Math.max(share, 0.6)) {
        out.push({
          id: `trend-${e.id}`,
          tone: 'warn',
          title: `${e.icon} ${e.name} en hausse`,
          body: `${fmt(now)} ce mois-ci contre ${fmt(round(avg))} en moyenne.`,
          action: { kind: 'open-envelope', ref: e.id, label: 'Détails' },
          weight: 50,
        });
      }
    }
  }

  // Subscription / recurring detection
  for (const s of detectRecurringCandidates(data, ym)) {
    out.push({
      id: `sub-${s.key}`,
      tone: 'info',
      title: `Dépense régulière détectée : ${s.desc}`,
      body: `${fmt(s.amount)} chaque mois vers le ${s.day}. Ajoutez-la aux factures pour la prévoir.`,
      action: { kind: 'add-recurring', label: 'Ajouter', payload: s },
      weight: 35,
    });
  }

  // Goals
  for (const g of data.goals.filter((x) => !x.archived)) {
    const p = goalProgress(data, g);
    if (p.done) continue;
    if (p.onTrack === false && p.neededMonthly !== null) {
      out.push({
        id: `goal-${g.id}`,
        tone: 'warn',
        title: `${g.icon} ${g.name} en retard`,
        body: `Il faut ${fmt(p.neededMonthly)} / mois pour l’atteindre à temps.`,
        action: { kind: 'open-goal', ref: g.id, label: 'Ajuster' },
        weight: 45,
      });
    }
  }

  if (m.health && m.health.score >= 80 && m.phase === 'current' && out.every((i) => i.tone !== 'bad')) {
    out.push({
      id: 'health-good',
      tone: 'good',
      title: 'Budget sous contrôle',
      body: `Score santé ${m.health.score}/100. Continuez comme ça.`,
      weight: 20,
    });
  }

  return out.sort((a, b) => b.weight - a.weight);
}

export interface RecurringCandidate {
  key: string;
  desc: string;
  amount: number;
  day: number;
  envelopeId?: string;
}

/** Finds expenses repeated with the same description and amount in at least 2 of the last 3 months. */
export function detectRecurringCandidates(data: AppData, ym: string): RecurringCandidate[] {
  const known = new Set(data.recurring.map((r) => normalizeText(r.name)));
  const seen = new Map<string, { months: Set<string>; desc: string; amount: number; day: number; envelopeId?: string }>();
  for (let i = 0; i < 3; i++) {
    const m = addMonths(ym, -i);
    for (const t of txOfMonth(data, m)) {
      if (t.type !== 'expense' || t.recurringId || t.amount < 5) continue;
      const key = `${normalizeText(t.desc)}|${Math.round(t.amount)}`;
      if (!normalizeText(t.desc) || known.has(normalizeText(t.desc))) continue;
      let s = seen.get(key);
      if (!s) seen.set(key, (s = { months: new Set(), desc: t.desc, amount: t.amount, day: Number(t.date.slice(8, 10)), envelopeId: t.envelopeId }));
      s.months.add(m);
    }
  }
  return [...seen.entries()]
    .filter(([, s]) => s.months.size >= 2)
    .slice(0, 3)
    .map(([key, s]) => ({ key, desc: s.desc, amount: s.amount, day: s.day, envelopeId: s.envelopeId }));
}

/** Can I afford X right now? Pure local answer used by the assistant without AI. */
export function affordability(data: AppData, ym: string, amount: number, envelopeId?: string) {
  const m = computeMonth(data, ym);
  const env = envelopeId ? m.envelopes.find((r) => r.env.id === envelopeId) : undefined;
  const fromEnvelope = env ? env.available : undefined;
  const verdict: 'yes' | 'tight' | 'no' =
    amount <= (fromEnvelope ?? m.flexibleLeft) ? (amount <= (m.safeToday ?? Infinity) * 3 ? 'yes' : 'tight') : amount <= m.flexibleLeft ? 'tight' : 'no';
  return { verdict, flexibleLeft: m.flexibleLeft, safeToday: m.safeToday, fromEnvelope, daysLeft: m.daysLeft };
}
