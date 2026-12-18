import { GROUP_ORDER, ratiosFor } from './defaults';
import type { Account, AppData, Envelope, Goal, Group, MonthPlan, Recurring, Transaction } from './types';
import {
  addMonths,
  clamp,
  currentMonth,
  daysInMonth,
  diffDays,
  monthOf,
  monthsBetween,
  pad,
  round,
  sum,
  today,
} from './util';

// ============================================================================
// Indexing & memoization — the AppData object is immutable, so we cache
// derived results per object identity.
// ============================================================================

interface Index {
  byMonth: Map<string, Transaction[]>;
  months: string[]; // sorted explicit plan months
  firstMonth: string;
}

const indexCache = new WeakMap<AppData, Index>();
const monthCache = new WeakMap<AppData, Map<string, MonthSummary>>();
const flowCache = new WeakMap<AppData, Map<string, Map<string, EnvelopeFlow>>>();

function getIndex(data: AppData): Index {
  let idx = indexCache.get(data);
  if (idx) return idx;
  const byMonth = new Map<string, Transaction[]>();
  for (const t of data.transactions) {
    const m = monthOf(t.date);
    let list = byMonth.get(m);
    if (!list) byMonth.set(m, (list = []));
    list.push(t);
  }
  const months = Object.keys(data.months).sort();
  const all = [...months, ...byMonth.keys()].sort();
  idx = { byMonth, months, firstMonth: all[0] || currentMonth() };
  indexCache.set(data, idx);
  return idx;
}

export function txOfMonth(data: AppData, ym: string): Transaction[] {
  return getIndex(data).byMonth.get(ym) || [];
}

export function firstMonth(data: AppData): string {
  return getIndex(data).firstMonth;
}

// ============================================================================
// Plans
// ============================================================================

export interface ResolvedPlan extends MonthPlan {
  inherited: boolean;
  from?: string;
}

/**
 * The plan for a month: explicit if saved, otherwise inherited from the latest
 * earlier explicit plan (budgets roll forward automatically). Months before the
 * first plan get an empty plan.
 */
export function getPlan(data: AppData, ym: string): ResolvedPlan {
  const explicit = data.months[ym];
  if (explicit) return { ...explicit, ratios: explicit.ratios ?? ratiosFor(explicit.strategy), inherited: false };
  const months = getIndex(data).months;
  let from: string | undefined;
  for (let i = months.length - 1; i >= 0; i--) {
    if (months[i] < ym) {
      from = months[i];
      break;
    }
  }
  if (from) {
    const p = data.months[from];
    return { income: p.income, strategy: p.strategy, ratios: p.ratios, allocations: { ...p.allocations }, inherited: true, from };
  }
  return { income: 0, strategy: 'balanced', ratios: ratiosFor('balanced'), allocations: {}, inherited: true };
}

// ============================================================================
// Envelope flows with rollover
// ============================================================================

export interface EnvelopeFlow {
  allocated: number;
  carryIn: number;
  spent: number; // net of refunds
  available: number;
}

function netSpentByEnvelope(txs: Transaction[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const t of txs) {
    if (!t.envelopeId) continue;
    if (t.type === 'expense') map.set(t.envelopeId, (map.get(t.envelopeId) || 0) + t.amount);
    else if (t.type === 'income') map.set(t.envelopeId, (map.get(t.envelopeId) || 0) - t.amount);
  }
  return map;
}

export function envelopeFlows(data: AppData, ym: string): Map<string, EnvelopeFlow> {
  let perData = flowCache.get(data);
  if (!perData) flowCache.set(data, (perData = new Map()));
  const hit = perData.get(ym);
  if (hit) return hit;

  const start = getIndex(data).firstMonth < ym ? getIndex(data).firstMonth : ym;
  const span = Math.min(240, monthsBetween(start, ym)); // safety cap: 20 years
  let m = addMonths(ym, -span);
  const carry = new Map<string, number>();
  let result = new Map<string, EnvelopeFlow>();
  for (let i = 0; i <= span; i++) {
    const plan = getPlan(data, m);
    const spentMap = netSpentByEnvelope(txOfMonth(data, m));
    const flows = new Map<string, EnvelopeFlow>();
    for (const e of data.envelopes) {
      const allocated = plan.allocations[e.id] || 0;
      const carryIn = carry.get(e.id) || 0;
      const spent = round(spentMap.get(e.id) || 0);
      const available = round(allocated + carryIn - spent);
      flows.set(e.id, { allocated, carryIn: round(carryIn), spent, available });
      carry.set(e.id, e.rollover ? available : 0);
    }
    if (!perData.has(m)) perData.set(m, flows);
    result = flows;
    m = addMonths(m, 1);
  }
  return result;
}

// ============================================================================
// Accounts, goals
// ============================================================================

export function accountBalances(data: AppData): Map<string, number> {
  const map = new Map<string, number>();
  for (const a of data.accounts) map.set(a.id, a.openingBalance || 0);
  for (const t of data.transactions) {
    if (t.type === 'income' && t.accountId) map.set(t.accountId, (map.get(t.accountId) || 0) + t.amount);
    else if (t.type === 'expense' && t.accountId) map.set(t.accountId, (map.get(t.accountId) || 0) - t.amount);
    else if (t.type === 'transfer') {
      if (t.accountId) map.set(t.accountId, (map.get(t.accountId) || 0) - t.amount);
      if (t.toAccountId) map.set(t.toAccountId, (map.get(t.toAccountId) || 0) + t.amount);
    }
  }
  for (const [k, v] of map) map.set(k, round(v));
  return map;
}

export function netWorth(data: AppData, balances = accountBalances(data)): number {
  return sum(
    data.accounts.filter((a: Account) => !a.excludeFromTotal && !a.archived),
    (a) => balances.get(a.id) || 0,
  );
}

export interface GoalProgress {
  goal: Goal;
  saved: number;
  remaining: number;
  pct: number;
  monthsLeft: number | null;
  neededMonthly: number | null;
  avgMonthly: number; // last 3 months of contributions
  etaMonth: string | null;
  onTrack: boolean | null;
  done: boolean;
}

export function goalProgress(data: AppData, goal: Goal, ref = today()): GoalProgress {
  let saved = goal.startAmount || 0;
  const recent = new Map<string, number>();
  const refMonth = monthOf(ref);
  for (const t of data.transactions) {
    if (t.goalId !== goal.id) continue;
    const delta = t.type === 'income' ? -t.amount : t.amount;
    saved += delta;
    const m = monthOf(t.date);
    const age = monthsBetween(m, refMonth);
    if (age >= 0 && age < 3) recent.set(m, (recent.get(m) || 0) + delta);
  }
  saved = round(saved);
  const remaining = round(Math.max(0, goal.target - saved));
  const pct = goal.target > 0 ? clamp(saved / goal.target, 0, 1) : 0;
  const done = remaining <= 0;
  let monthsLeft: number | null = null;
  let neededMonthly: number | null = null;
  if (goal.deadline) {
    monthsLeft = Math.max(0, monthsBetween(refMonth, monthOf(goal.deadline)) + 1);
    neededMonthly = done ? 0 : monthsLeft > 0 ? Math.ceil(remaining / monthsLeft) : remaining;
  }
  const avgMonthly = round([...recent.values()].reduce((s, v) => s + v, 0) / 3);
  const pace = goal.monthly && goal.monthly > 0 ? goal.monthly : avgMonthly;
  const etaMonth = done ? refMonth : pace > 0 ? addMonths(refMonth, Math.ceil(remaining / pace)) : null;
  const onTrack = done ? true : neededMonthly === null ? null : pace >= neededMonthly - 0.001;
  return { goal, saved, remaining, pct, monthsLeft, neededMonthly, avgMonthly, etaMonth, onTrack, done };
}

// ============================================================================
// Recurring bills
// ============================================================================

export type BillStatus = 'paid' | 'overdue' | 'due-soon' | 'upcoming';

export interface BillRow {
  rec: Recurring;
  dueDate: string;
  status: BillStatus;
  paidTx?: Transaction;
}

export function billsForMonth(data: AppData, ym: string, ref = today()): BillRow[] {
  const txs = txOfMonth(data, ym);
  const dim = daysInMonth(ym);
  const active = data.recurring.filter((r) => r.active);
  // Explicit links first, then auto-match a manual operation on the same envelope
  // with (almost) the same amount, so a bill paid "by hand" is not shown as overdue.
  const used = new Set(txs.filter((t) => t.recurringId).map((t) => t.id));
  const matched = new Map<string, Transaction>();
  for (const rec of active) {
    const linked = txs.find((t) => t.recurringId === rec.id);
    if (linked) matched.set(rec.id, linked);
  }
  for (const rec of active) {
    if (matched.has(rec.id) || !rec.envelopeId) continue;
    const tol = Math.max(1, rec.amount * 0.05);
    const t = txs.find((x) => !used.has(x.id) && x.type === rec.type && x.envelopeId === rec.envelopeId && Math.abs(x.amount - rec.amount) <= tol);
    if (t) {
      used.add(t.id);
      matched.set(rec.id, t);
    }
  }
  return active
    .map((rec) => {
      const dueDate = `${ym}-${pad(Math.min(rec.dayOfMonth, dim))}`;
      const paidTx = matched.get(rec.id);
      let status: BillStatus = 'upcoming';
      if (paidTx) status = 'paid';
      else if (dueDate < ref) status = 'overdue';
      else if (diffDays(dueDate, ref) <= 3) status = 'due-soon';
      return { rec, dueDate, status, paidTx };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

// ============================================================================
// Month summary
// ============================================================================

export type EnvelopeStatus = 'idle' | 'ok' | 'warn' | 'over';

export interface EnvelopeRow extends EnvelopeFlow {
  env: Envelope;
  budget: number; // allocated + carryIn
  pct: number; // spent / budget
  status: EnvelopeStatus;
}

export interface GroupRow {
  group: Group;
  target: number; // income * ratio
  allocated: number;
  spent: number;
  available: number;
}

export interface Health {
  score: number;
  label: 'Excellent' | 'Bon' | 'Fragile' | 'Critique';
  parts: { adherence: number; savings: number; pace: number; buffer: number };
}

export interface MonthSummary {
  ym: string;
  plan: ResolvedPlan;
  phase: 'past' | 'current' | 'future';
  dayIndex: number; // days elapsed incl. today (current), dim (past), 0 (future)
  dim: number;
  daysLeft: number; // incl. today
  plannedIncome: number;
  receivedIncome: number;
  base: number; // money to budget this month
  allocated: number;
  toAllocate: number;
  consumption: number; // needs + wants + uncategorized, net of refunds
  saved: number; // savings envelopes
  remaining: number; // base - consumption - saved
  envelopes: EnvelopeRow[];
  groups: GroupRow[];
  bills: BillRow[];
  unpaidBills: number;
  safeToday: number | null;
  flexibleLeft: number;
  expectedByNow: number;
  pace: number | null; // consumption / expected (1 = on track)
  projectedConsumption: number;
  projectedLeftover: number;
  savingsRate: number;
  dailyCumulative: number[]; // consumption cumulative by day
  txCount: number;
  health: Health | null;
}

function envStatus(spent: number, budget: number, timeShare: number): EnvelopeStatus {
  if (budget <= 0 && spent <= 0) return 'idle';
  if (spent > budget + 0.0005) return 'over';
  const pct = budget > 0 ? spent / budget : 1;
  if (pct >= 0.9 || (timeShare < 0.75 && pct > timeShare + 0.25)) return 'warn';
  return 'ok';
}

export function computeMonth(data: AppData, ym: string, ref = today()): MonthSummary {
  let perData = monthCache.get(data);
  if (!perData) monthCache.set(data, (perData = new Map()));
  const key = `${ym}|${ref}`;
  const hit = perData.get(key);
  if (hit) return hit;

  const plan = getPlan(data, ym);
  const txs = txOfMonth(data, ym);
  const flows = envelopeFlows(data, ym);
  const dim = daysInMonth(ym);
  const refMonth = monthOf(ref);
  const phase: MonthSummary['phase'] = ym < refMonth ? 'past' : ym > refMonth ? 'future' : 'current';
  const dayIndex = phase === 'past' ? dim : phase === 'future' ? 0 : Number(ref.slice(8, 10));
  const daysLeft = phase === 'past' ? 0 : phase === 'future' ? dim : dim - dayIndex + 1;
  const timeShare = dim > 0 ? dayIndex / dim : 0;

  const envById = new Map(data.envelopes.map((e) => [e.id, e]));
  const receivedIncome = sum(
    txs.filter((t) => t.type === 'income' && !t.envelopeId && !t.goalId),
    (t) => t.amount,
  );
  const plannedIncome = plan.income || 0;
  const base = round(Math.max(plannedIncome, receivedIncome));

  const envelopes: EnvelopeRow[] = [];
  for (const e of [...data.envelopes].sort((a, b) => a.order - b.order)) {
    const f = flows.get(e.id) || { allocated: 0, carryIn: 0, spent: 0, available: 0 };
    if (e.archived && f.spent === 0 && f.allocated === 0 && f.carryIn === 0) continue;
    const budget = round(f.allocated + f.carryIn);
    envelopes.push({
      ...f,
      env: e,
      budget,
      pct: budget > 0 ? f.spent / budget : f.spent > 0 ? 1.5 : 0,
      status: envStatus(f.spent, budget, phase === 'current' ? timeShare : 1),
    });
  }

  const allocated = sum(
    data.envelopes.filter((e) => !e.archived),
    (e) => plan.allocations[e.id] || 0,
  );

  let consumption = 0;
  let saved = 0;
  const daily = new Array<number>(dim).fill(0);
  for (const t of txs) {
    if (t.type === 'transfer') continue;
    const env = t.envelopeId ? envById.get(t.envelopeId) : undefined;
    const sign = t.type === 'expense' ? 1 : t.envelopeId ? -1 : 0; // income without envelope = revenue, not refund
    if (sign === 0) continue;
    if (env?.group === 'savings' || (t.goalId && !env)) saved += sign * t.amount;
    else {
      consumption += sign * t.amount;
      const d = Number(t.date.slice(8, 10)) - 1;
      if (d >= 0 && d < dim) daily[d] += sign * t.amount;
    }
  }
  consumption = round(consumption);
  saved = round(saved);
  const dailyCumulative: number[] = [];
  daily.reduce((acc, v, i) => (dailyCumulative[i] = round(acc + v)), 0);

  const groups: GroupRow[] = GROUP_ORDER.map((g) => {
    const rows = envelopes.filter((r) => r.env.group === g);
    return {
      group: g,
      target: round((base * (plan.ratios?.[g] ?? 0)) / 100),
      allocated: sum(rows, (r) => r.allocated),
      spent: sum(rows, (r) => r.spent),
      available: sum(rows, (r) => r.available),
    };
  });

  const bills = billsForMonth(data, ym, ref);
  const unpaid = bills.filter((b) => b.status !== 'paid' && b.rec.type === 'expense');
  const unpaidBills = sum(unpaid, (b) => b.rec.amount);

  // Flexible money left in needs/wants envelopes, minus what unpaid bills will take.
  const availByEnv = new Map(envelopes.map((r) => [r.env.id, Math.max(0, r.available)]));
  let reserved = 0;
  for (const b of unpaid) {
    const envId = b.rec.envelopeId;
    const env = envId ? envById.get(envId) : undefined;
    if (env?.group === 'savings') continue;
    if (envId && availByEnv.has(envId)) {
      const take = Math.min(b.rec.amount, availByEnv.get(envId) || 0);
      availByEnv.set(envId, (availByEnv.get(envId) || 0) - take);
      reserved += take;
    } else reserved += b.rec.amount;
  }
  const flexibleRaw = sum(
    envelopes.filter((r) => r.env.group !== 'savings'),
    (r) => Math.max(0, r.available),
  );
  const flexibleLeft = round(Math.max(0, flexibleRaw - reserved));
  // Whole units, rounded down: a daily allowance should never round up past what is left.
  const safeToday = phase === 'current' ? Math.floor(flexibleLeft / Math.max(1, daysLeft)) : null;

  const consumptionBudget = sum(
    envelopes.filter((r) => r.env.group !== 'savings'),
    (r) => r.budget,
  );
  // Recurring bills are lumpy (rent on the 1st): pace and forecast only look at day-to-day spending.
  const consumptionBills = bills.filter((b) => b.rec.type === 'expense' && envById.get(b.rec.envelopeId || '')?.group !== 'savings');
  const billTotal = sum(consumptionBills, (b) => b.rec.amount);
  const paidBillAmount = sum(
    consumptionBills.filter((b) => b.paidTx),
    (b) => b.paidTx!.amount,
  );
  const share = phase === 'current' ? timeShare : phase === 'past' ? 1 : 0;
  const flexBudget = Math.max(0, consumptionBudget - billTotal);
  const expectedFlex = flexBudget * share;
  const expectedByNow = round(expectedFlex + paidBillAmount);
  const pace = expectedFlex > 0 ? Math.max(0, consumption - paidBillAmount) / expectedFlex : null;
  let projectedConsumption = consumption;
  if (phase === 'current') {
    const daytoday = Math.max(0, consumption - paidBillAmount);
    const avg = dayIndex > 0 ? daytoday / dayIndex : 0;
    projectedConsumption = round(consumption + avg * Math.max(0, daysLeft - 1) + unpaidBills);
  } else if (phase === 'future') {
    projectedConsumption = consumptionBudget;
  }
  const savingsPlanned = groups.find((g) => g.group === 'savings')!.allocated;
  const projectedLeftover = round(base - projectedConsumption - Math.max(saved, phase === 'past' ? saved : savingsPlanned));
  const savingsRate = base > 0 ? saved / base : 0;

  const summary: MonthSummary = {
    ym,
    plan,
    phase,
    dayIndex,
    dim,
    daysLeft,
    plannedIncome,
    receivedIncome,
    base,
    allocated,
    toAllocate: round(base - allocated),
    consumption,
    saved,
    remaining: round(base - consumption - saved),
    envelopes,
    groups,
    bills,
    unpaidBills,
    safeToday,
    flexibleLeft,
    expectedByNow,
    pace,
    projectedConsumption,
    projectedLeftover,
    savingsRate,
    dailyCumulative,
    txCount: txs.length,
    health: null,
  };
  summary.health = computeHealth(data, summary);
  perData.set(key, summary);
  return summary;
}

// ============================================================================
// Health score (0-100), fully explainable
// ============================================================================

export function computeHealth(data: AppData, m: MonthSummary): Health | null {
  if (m.base <= 0 && m.txCount === 0) return null;
  const consumptionBudget = sum(
    m.envelopes.filter((r) => r.env.group !== 'savings'),
    (r) => r.budget,
  );
  const overspend = sum(
    m.envelopes.filter((r) => r.env.group !== 'savings' && r.available < 0),
    (r) => -r.available,
  );
  const adherence = 40 * (1 - clamp((overspend / Math.max(1, consumptionBudget)) * 2.5, 0, 1));

  const savingsTarget = m.groups.find((g) => g.group === 'savings')!.target;
  const savingsAlloc = m.groups.find((g) => g.group === 'savings')!.allocated;
  const savingsBase = m.phase === 'past' ? m.saved : Math.max(m.saved, savingsAlloc);
  const savings = savingsTarget > 0 ? 25 * clamp(savingsBase / savingsTarget, 0, 1) : m.base > 0 ? 10 : 0;

  let pace = 20;
  if (m.pace !== null && m.phase !== 'future') pace = 20 * clamp(1 - (m.pace - 1) * 2, 0, 1);
  if (m.consumption > m.base && m.base > 0) pace = 0;

  // Buffer: how many months of spending the accounts can cover.
  const hist = monthHistory(data, m.ym, 3).filter((h) => h.consumption > 0);
  const avgSpend = hist.length ? hist.reduce((s, h) => s + h.consumption, 0) / hist.length : consumptionBudget;
  const nw = netWorth(data);
  const buffer = avgSpend > 0 ? 15 * clamp(nw / avgSpend / 3, 0, 1) : nw > 0 ? 15 : 0;

  const score = Math.round(adherence + savings + pace + buffer);
  const label = score >= 80 ? 'Excellent' : score >= 62 ? 'Bon' : score >= 42 ? 'Fragile' : 'Critique';
  return {
    score,
    label,
    parts: {
      adherence: Math.round(adherence),
      savings: Math.round(savings),
      pace: Math.round(pace),
      buffer: Math.round(buffer),
    },
  };
}

// ============================================================================
// Multi-month history (used for charts, insights, buffer)
// ============================================================================

export interface MonthPoint {
  ym: string;
  base: number;
  receivedIncome: number;
  consumption: number;
  saved: number;
  byGroup: Record<Group, number>;
  byEnvelope: Map<string, number>;
}

/** Light-weight per-month totals for the `count` months ending at `endYm` (inclusive), oldest first. */
export function monthHistory(data: AppData, endYm: string, count: number): MonthPoint[] {
  const envById = new Map(data.envelopes.map((e) => [e.id, e]));
  const out: MonthPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const ym = addMonths(endYm, -i);
    const txs = txOfMonth(data, ym);
    const plan = getPlan(data, ym);
    const byGroup: Record<Group, number> = { needs: 0, wants: 0, savings: 0 };
    const byEnvelope = new Map<string, number>();
    let consumption = 0;
    let saved = 0;
    let receivedIncome = 0;
    for (const t of txs) {
      if (t.type === 'transfer') continue;
      if (t.type === 'income' && !t.envelopeId) {
        if (!t.goalId) receivedIncome += t.amount;
        continue;
      }
      const sign = t.type === 'expense' ? 1 : -1;
      const env = t.envelopeId ? envById.get(t.envelopeId) : undefined;
      const g: Group = env?.group || 'needs';
      if (env?.group === 'savings' || (t.goalId && !env)) saved += sign * t.amount;
      else consumption += sign * t.amount;
      byGroup[g] += sign * t.amount;
      if (t.envelopeId) byEnvelope.set(t.envelopeId, (byEnvelope.get(t.envelopeId) || 0) + sign * t.amount);
    }
    out.push({
      ym,
      base: round(Math.max(plan.income || 0, receivedIncome)),
      receivedIncome: round(receivedIncome),
      consumption: round(consumption),
      saved: round(saved),
      byGroup: { needs: round(byGroup.needs), wants: round(byGroup.wants), savings: round(byGroup.savings) },
      byEnvelope,
    });
  }
  return out;
}

/** All months that have a plan or transactions, newest first, always including the current month. */
export function knownMonths(data: AppData): string[] {
  const idx = getIndex(data);
  const set = new Set<string>([...idx.months, ...idx.byMonth.keys(), currentMonth()]);
  return [...set].sort().reverse();
}
