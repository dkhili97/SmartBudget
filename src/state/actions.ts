// All data mutations live here so screens stay declarative.
import { ratiosFor, suggestAllocations } from '../core/defaults';
import { getPlan } from '../core/engine';
import type {
  Account,
  AppData,
  Envelope,
  Goal,
  MonthPlan,
  Preset,
  Ratios,
  Recurring,
  Settings,
  StrategyId,
  Transaction,
} from '../core/types';
import { monthOf, nowTime, round, today, uid } from '../core/util';
import { store, toast, toastUndo } from './store';

const now = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export type TxInput = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;

function cleanTx(t: TxInput): TxInput {
  const out: TxInput = { ...t, amount: round(Math.abs(t.amount)), desc: t.desc.trim() || (t.type === 'income' ? 'Revenu' : t.type === 'transfer' ? 'Virement' : 'Dépense') };
  if (out.type === 'transfer') {
    delete out.envelopeId;
    delete out.goalId;
  } else delete out.toAccountId;
  return out;
}

export function addTransactions(list: TxInput[], log?: string): string[] {
  const ids: string[] = [];
  store.update(
    (d) => {
      const created = list.map((t) => {
        const id = uid('tx');
        ids.push(id);
        return { ...cleanTx(t), id, createdAt: now(), updatedAt: now() } as Transaction;
      });
      return { ...d, transactions: [...created, ...d.transactions] };
    },
    { log },
  );
  return ids;
}

export function addTransaction(t: TxInput): string {
  return addTransactions([t])[0];
}

export function updateTransaction(id: string, patch: Partial<TxInput>) {
  store.update((d) => ({
    ...d,
    transactions: d.transactions.map((t) =>
      t.id === id ? ({ ...t, ...cleanTx({ ...t, ...patch } as TxInput), id: t.id, createdAt: t.createdAt, updatedAt: now() } as Transaction) : t,
    ),
  }));
}

export function deleteTransaction(id: string) {
  const t = store.get().transactions.find((x) => x.id === id);
  store.update((d) => ({ ...d, transactions: d.transactions.filter((x) => x.id !== id) }), { undoable: 'Suppression' });
  if (t) toastUndo(`« ${t.desc} » supprimée`);
}

export function duplicateTransaction(id: string) {
  const t = store.get().transactions.find((x) => x.id === id);
  if (!t) return;
  const { id: _i, createdAt: _c, updatedAt: _u, recurringId: _r, ...rest } = t;
  addTransaction({ ...rest, date: today(), time: nowTime(), source: 'manual' });
  toast('Opération dupliquée à aujourd’hui');
}

// ---------------------------------------------------------------------------
// Month plans
// ---------------------------------------------------------------------------

/** Writes a plan for `ym`, materializing an inherited plan first. */
export function updatePlan(ym: string, fn: (p: MonthPlan) => MonthPlan, log?: string) {
  store.update(
    (d) => {
      const { inherited: _i, from: _f, ...current } = getPlan(d, ym);
      return { ...d, months: { ...d.months, [ym]: fn({ ...current, allocations: { ...current.allocations } }) } };
    },
    { log },
  );
}

export function setIncome(ym: string, income: number) {
  updatePlan(ym, (p) => ({ ...p, income: round(Math.max(0, income)) }), `Revenu prévu de ${ym} : ${income}`);
}

export function setAllocation(ym: string, envelopeId: string, amount: number) {
  updatePlan(ym, (p) => ({ ...p, allocations: { ...p.allocations, [envelopeId]: round(Math.max(0, amount)) } }));
}

export function moveBudget(ym: string, fromId: string, toId: string, amount: number) {
  const d = store.get();
  const from = d.envelopes.find((e) => e.id === fromId);
  const to = d.envelopes.find((e) => e.id === toId);
  updatePlan(
    ym,
    (p) => ({
      ...p,
      allocations: {
        ...p.allocations,
        [fromId]: round((p.allocations[fromId] || 0) - amount),
        [toId]: round((p.allocations[toId] || 0) + amount),
      },
    }),
    `Déplacé ${amount} de « ${from?.name} » vers « ${to?.name} »`,
  );
}

export function applyStrategy(ym: string, strategy: StrategyId, ratios?: Ratios, refill = false) {
  const r = strategy === 'custom' ? ratios || ratiosFor('balanced') : ratiosFor(strategy);
  updatePlan(
    ym,
    (p) => ({
      ...p,
      strategy,
      ratios: r,
      allocations: refill ? suggestAllocations(p.income, r, store.get().envelopes) : p.allocations,
    }),
    `Stratégie ${strategy} (${r.needs}/${r.wants}/${r.savings})`,
  );
}

export function autoFillAllocations(ym: string) {
  updatePlan(ym, (p) => ({ ...p, allocations: suggestAllocations(p.income, p.ratios, store.get().envelopes) }), `Répartition automatique de ${ym}`);
}

/** Copies the plan of the previous month (or resets to inheritance). */
export function resetPlanToInherited(ym: string) {
  store.update((d) => {
    const months = { ...d.months };
    delete months[ym];
    return { ...d, months };
  });
}

// ---------------------------------------------------------------------------
// Envelopes
// ---------------------------------------------------------------------------

export function upsertEnvelope(e: Partial<Envelope> & { name: string; group: Envelope['group'] }, ym?: string, allocation?: number): string {
  let id = e.id || uid('env');
  store.update((d) => {
    const exists = d.envelopes.some((x) => x.id === id);
    const envelopes = exists
      ? d.envelopes.map((x) => (x.id === id ? { ...x, ...e, id } : x))
      : [...d.envelopes, { icon: '📌', rollover: false, order: d.envelopes.length, ...e, id } as Envelope];
    return { ...d, envelopes };
  }, { log: e.id ? undefined : `Nouvelle enveloppe « ${e.name} »` });
  if (ym && allocation !== undefined) setAllocation(ym, id, allocation);
  return id;
}

export function archiveEnvelope(id: string, archived = true) {
  store.update((d) => ({ ...d, envelopes: d.envelopes.map((e) => (e.id === id ? { ...e, archived } : e)) }), { undoable: 'Archivage' });
}

export function deleteEnvelope(id: string): 'deleted' | 'archived' {
  const used = store.get().transactions.some((t) => t.envelopeId === id);
  if (used) {
    archiveEnvelope(id);
    toastUndo('Enveloppe archivée (elle contient des opérations)');
    return 'archived';
  }
  store.update(
    (d) => ({
      ...d,
      envelopes: d.envelopes.filter((e) => e.id !== id),
      months: Object.fromEntries(
        Object.entries(d.months).map(([k, p]) => {
          const allocations = { ...p.allocations };
          delete allocations[id];
          return [k, { ...p, allocations }];
        }),
      ),
    }),
    { undoable: 'Suppression' },
  );
  toastUndo('Enveloppe supprimée');
  return 'deleted';
}

export function reorderEnvelope(id: string, dir: -1 | 1) {
  store.update((d) => {
    const env = d.envelopes.find((e) => e.id === id);
    if (!env) return d;
    const same = d.envelopes.filter((e) => e.group === env.group && !e.archived).sort((a, b) => a.order - b.order);
    const i = same.findIndex((e) => e.id === id);
    const j = i + dir;
    if (j < 0 || j >= same.length) return d;
    const a = same[i].order;
    const b = same[j].order;
    return { ...d, envelopes: d.envelopes.map((e) => (e.id === same[i].id ? { ...e, order: b } : e.id === same[j].id ? { ...e, order: a } : e)) };
  });
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export function upsertAccount(a: Partial<Account> & { name: string }): string {
  const id = a.id || uid('acc');
  store.update((d) => {
    const exists = d.accounts.some((x) => x.id === id);
    const accounts = exists
      ? d.accounts.map((x) => (x.id === id ? { ...x, ...a, id } : x))
      : [...d.accounts, { kind: 'checking', icon: '🏦', openingBalance: 0, ...a, id } as Account];
    const settings = d.settings.defaultAccountId ? d.settings : { ...d.settings, defaultAccountId: id };
    return { ...d, accounts, settings };
  }, { log: a.id ? undefined : `Nouveau compte « ${a.name} »` });
  return id;
}

export function deleteAccount(id: string) {
  const used = store.get().transactions.some((t) => t.accountId === id || t.toAccountId === id);
  if (used) {
    store.update((d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === id ? { ...a, archived: true } : a)) }), { undoable: 'Archivage' });
    toastUndo('Compte archivé (il contient des opérations)');
    return;
  }
  store.update(
    (d) => ({
      ...d,
      accounts: d.accounts.filter((a) => a.id !== id),
      settings: d.settings.defaultAccountId === id ? { ...d.settings, defaultAccountId: d.accounts.find((a) => a.id !== id)?.id } : d.settings,
    }),
    { undoable: 'Suppression' },
  );
  toastUndo('Compte supprimé');
}

/** Sets an account's real balance by adjusting its opening balance. */
export function reconcileAccount(id: string, currentComputed: number, realBalance: number) {
  store.update(
    (d) => ({
      ...d,
      accounts: d.accounts.map((a) => (a.id === id ? { ...a, openingBalance: round(a.openingBalance + (realBalance - currentComputed)) } : a)),
    }),
    { log: `Solde ajusté (${round(realBalance - currentComputed)})` },
  );
}

// ---------------------------------------------------------------------------
// Recurring bills
// ---------------------------------------------------------------------------

export function upsertRecurring(r: Partial<Recurring> & { name: string; amount: number; dayOfMonth: number }): string {
  const id = r.id || uid('rec');
  store.update((d) => {
    const exists = d.recurring.some((x) => x.id === id);
    const recurring = exists
      ? d.recurring.map((x) => (x.id === id ? { ...x, ...r, id } : x))
      : [...d.recurring, { type: 'expense', active: true, remind: true, ...r, id } as Recurring];
    return { ...d, recurring };
  }, { log: r.id ? undefined : `Nouvelle échéance « ${r.name} »` });
  return id;
}

export function deleteRecurring(id: string) {
  store.update((d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== id) }), { undoable: 'Suppression' });
  toastUndo('Échéance supprimée');
}

export function payBill(recId: string, ym: string, amount?: number) {
  const d = store.get();
  const r = d.recurring.find((x) => x.id === recId);
  if (!r) return;
  const day = ym === monthOf(today()) ? today() : `${ym}-${String(Math.min(r.dayOfMonth, 28)).padStart(2, '0')}`;
  addTransaction({
    type: r.type,
    amount: amount ?? r.amount,
    date: day,
    time: nowTime(),
    desc: r.name,
    envelopeId: r.envelopeId,
    accountId: r.accountId || d.settings.defaultAccountId,
    recurringId: r.id,
    source: 'recurring',
  });
  toast(`${r.name} marquée ${r.type === 'income' ? 'reçue' : 'payée'}`);
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export function upsertGoal(g: Partial<Goal> & { name: string; target: number }): string {
  const id = g.id || uid('goal');
  store.update((d) => {
    const exists = d.goals.some((x) => x.id === id);
    const goals = exists
      ? d.goals.map((x) => (x.id === id ? { ...x, ...g, id } : x))
      : [...d.goals, { icon: '🎯', startAmount: 0, createdAt: now(), ...g, id } as Goal];
    return { ...d, goals };
  }, { log: g.id ? undefined : `Nouvel objectif « ${g.name} »` });
  return id;
}

export function deleteGoal(id: string) {
  store.update(
    (d) => ({
      ...d,
      goals: d.goals.filter((g) => g.id !== id),
      transactions: d.transactions.map((t) => (t.goalId === id ? { ...t, goalId: undefined } : t)),
    }),
    { undoable: 'Suppression' },
  );
  toastUndo('Objectif supprimé');
}

export function contributeToGoal(goalId: string, amount: number, envelopeId: string | undefined, accountId: string | undefined, withdraw = false) {
  const g = store.get().goals.find((x) => x.id === goalId);
  if (!g) return;
  addTransaction({
    type: withdraw ? 'income' : 'expense',
    amount,
    date: today(),
    time: nowTime(),
    desc: `${withdraw ? 'Retrait' : 'Versement'} · ${g.name}`,
    envelopeId: withdraw ? undefined : envelopeId,
    accountId,
    goalId,
    source: 'manual',
  });
  toast(withdraw ? 'Retrait enregistré' : `Versement ajouté à ${g.name}`);
}

// ---------------------------------------------------------------------------
// Presets, settings
// ---------------------------------------------------------------------------

export function upsertPreset(p: Partial<Preset> & { label: string; amount: number }) {
  const id = p.id || uid('pre');
  store.update((d) => {
    const exists = d.presets.some((x) => x.id === id);
    return { ...d, presets: exists ? d.presets.map((x) => (x.id === id ? { ...x, ...p, id } : x)) : [...d.presets, { icon: '⭐', ...p, id } as Preset] };
  });
}

export function deletePreset(id: string) {
  store.update((d) => ({ ...d, presets: d.presets.filter((p) => p.id !== id) }), { undoable: 'Suppression' });
}

type DeepPartialSettings = Partial<Omit<Settings, 'ai' | 'drive' | 'updates' | 'reminders'>> & {
  ai?: Partial<Settings['ai']>;
  drive?: Partial<Settings['drive']>;
  updates?: Partial<Settings['updates']>;
  reminders?: Partial<Settings['reminders']>;
};

export function updateSettings(patch: DeepPartialSettings) {
  store.update((d) => ({
    ...d,
    settings: {
      ...d.settings,
      ...patch,
      ai: { ...d.settings.ai, ...(patch.ai || {}) },
      drive: { ...d.settings.drive, ...(patch.drive || {}) },
      updates: { ...d.settings.updates, ...(patch.updates || {}) },
      reminders: { ...d.settings.reminders, ...(patch.reminders || {}) },
    },
  }));
}

export function setAiReview(ym: string, cache: AppData['aiReviews'][string]) {
  store.update((d) => ({ ...d, aiReviews: { ...d.aiReviews, [ym]: cache } }));
}

export function eraseAllData(fresh: AppData) {
  store.replace(fresh);
}
