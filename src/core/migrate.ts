// Migration of SmartBudget v1.x data (localStorage key "budgetApp_Final_Karim")
// into the v2 ledger model. Nothing is deleted from the v1 key.
import { defaultSettings, emptyData, normalizeData, ratiosFor } from './defaults';
import type { AccountKind, AppData, Envelope, Group, MonthPlan, Ratios, StrategyId, Transaction } from './types';
import { isValidDate, isValidMonth, normalizeText, uid } from './util';

export const V1_STORAGE_KEY = 'budgetApp_Final_Karim';

const ICONS: Array<[RegExp, string]> = [
  [/loyer|logement|maison/, '🏠'],
  [/steg|sonede|facture|telecom|internet|electric/, '💡'],
  [/course|aliment|supermarch|epicer/, '🛒'],
  [/transport|carbur|taxi|voiture/, '🚕'],
  [/sante|pharma|medec/, '💊'],
  [/cafe|resto|restaurant|sortie/, '☕'],
  [/loisir|abonnement|netflix/, '🎬'],
  [/shopping|achat|vetement/, '🛍️'],
  [/urgence|secours/, '🛟'],
  [/projet|invest|objectif/, '🎯'],
  [/epargne/, '💰'],
  [/ecole|educ|enfant/, '🎒'],
];

export function guessIcon(name: string, group: Group): string {
  const n = normalizeText(name);
  for (const [re, icon] of ICONS) if (re.test(n)) return icon;
  return group === 'needs' ? '📌' : group === 'wants' ? '✨' : '💰';
}

function v1Ratios(strategy: string, custom?: Ratios): { strategy: StrategyId; ratios: Ratios } {
  switch (strategy) {
    case 'aggressive':
      return { strategy: 'custom', ratios: { needs: 30, wants: 20, savings: 50 } };
    case 'light':
      return { strategy: 'custom', ratios: { needs: 50, wants: 45, savings: 5 } };
    case 'custom':
      return { strategy: 'custom', ratios: custom && custom.needs + custom.wants + custom.savings > 0 ? custom : ratiosFor('balanced') };
    default:
      return { strategy: 'balanced', ratios: ratiosFor('balanced') };
  }
}

function fixDate(d: unknown, fallback: string): string {
  if (typeof d !== 'string') return fallback;
  if (isValidDate(d.slice(0, 10))) return d.slice(0, 10);
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return fallback;
}

export function isV1Data(x: any): boolean {
  return !!x && typeof x === 'object' && typeof x.income === 'number' && Array.isArray(x.items) && Array.isArray(x.transactions);
}

export function migrateV1(v1: any): AppData {
  const data = emptyData();
  const now = new Date().toISOString();
  const activePeriod: string = isValidMonth(v1.selectedPeriodMonth) ? v1.selectedPeriodMonth : now.slice(0, 7);

  // ---- envelopes: unify items across all periods by (group, name)
  const envByKey = new Map<string, Envelope>();
  const itemToEnv = new Map<string, string>();
  const addItem = (it: any) => {
    if (!it || typeof it.name !== 'string') return;
    const group: Group = ['needs', 'wants', 'savings'].includes(it.category) ? it.category : 'needs';
    const key = `${group}|${normalizeText(it.name)}`;
    let env = envByKey.get(key);
    if (!env) {
      env = {
        id: uid('env'),
        name: it.name.trim(),
        group,
        icon: guessIcon(it.name, group),
        rollover: group === 'savings',
        order: envByKey.size,
      };
      envByKey.set(key, env);
    }
    if (it.id) itemToEnv.set(String(it.id), env.id);
  };
  (v1.items || []).forEach(addItem);
  const reports: any[] = Array.isArray(v1.monthlyReports) ? v1.monthlyReports : [];
  reports.forEach((r) => (r.itemsSnapshot || []).forEach(addItem));
  data.envelopes = [...envByKey.values()];
  if (!data.envelopes.length) data.envelopes = emptyData().envelopes;

  const planFrom = (income: number, strategy: string, custom: Ratios | undefined, items: any[]): MonthPlan => {
    const r = v1Ratios(strategy, custom);
    const allocations: Record<string, number> = {};
    for (const it of items || []) {
      const envId = itemToEnv.get(String(it.id));
      if (!envId) continue;
      allocations[envId] = (allocations[envId] || 0) + (Number(it.budget) || 0) + (Number(it.carriedOverBudget) || 0);
    }
    return { income: Number(income) || 0, strategy: r.strategy, ratios: r.ratios, allocations };
  };

  // ---- months
  for (const r of reports) {
    if (!isValidMonth(r.periodMonth) || r.periodMonth === activePeriod) continue;
    data.months[r.periodMonth] = planFrom(r.allocatedBudget, r.strategy, r.customRatios, r.itemsSnapshot);
  }
  data.months[activePeriod] = planFrom(v1.income, v1.strategy, v1.customRatios, v1.items);

  // ---- transactions (active + every archived snapshot, de-duplicated by id)
  const seen = new Set<string>();
  const txs: Transaction[] = [];
  const pushTx = (t: any, periodFallback: string) => {
    if (!t || typeof t.amount !== 'number' || !(t.amount > 0)) return;
    const id = String(t.id || uid('tx'));
    if (seen.has(id)) return;
    seen.add(id);
    const type: Transaction['type'] = t.type === 'income' ? 'income' : 'expense';
    const envelopeId = t.itemId ? itemToEnv.get(String(t.itemId)) : undefined;
    txs.push({
      id,
      type,
      amount: t.amount,
      date: fixDate(t.date, `${periodFallback}-01`),
      time: typeof t.time === 'string' ? t.time.slice(0, 5) : undefined,
      desc: String(t.desc || (type === 'income' ? 'Revenu' : 'Dépense')),
      envelopeId: type === 'income' && !envelopeId ? undefined : envelopeId,
      notes: t.notes || undefined,
      source: 'import',
      createdAt: now,
      updatedAt: now,
    });
  };
  (v1.transactions || []).forEach((t: any) => pushTx(t, activePeriod));
  reports.forEach((r) => (r.transactionsSnapshot || []).forEach((t: any) => pushTx(t, r.periodMonth || activePeriod)));
  data.transactions = txs;

  // ---- accounts
  const kindMap: Record<string, AccountKind> = { checking: 'checking', savings: 'savings', cash: 'cash', emergency: 'savings', investment: 'investment' };
  if (Array.isArray(v1.wallets) && v1.wallets.length) {
    data.accounts = v1.wallets.map((w: any) => ({
      id: String(w.id || uid('acc')),
      name: String(w.name || 'Compte'),
      kind: kindMap[w.type] || 'other',
      icon: w.icon || '🏦',
      openingBalance: Number(w.balance) || 0,
      excludeFromTotal: !!w.excludeFromAnalytics,
    }));
    data.settings.defaultAccountId = undefined; // old transactions were never linked to accounts
  }

  // ---- goals
  const goalIcons: Record<string, string> = { emergency: '🛟', housing: '🏠', travel: '✈️', investment: '📈', vehicle: '🚗', other: '🎯' };
  data.goals = (v1.goals || []).map((g: any) => ({
    id: String(g.id || uid('goal')),
    name: String(g.title || 'Objectif'),
    icon: goalIcons[g.category] || '🎯',
    target: Number(g.targetAmount) || 0,
    startAmount: Number(g.currentAmount) || 0,
    deadline: isValidDate(g.targetDate) ? g.targetDate : undefined,
    monthly: Number(g.monthlyContribution) || undefined,
    createdAt: g.createdAt || now,
  }));

  // ---- recurring bills (v1 fixed charges)
  data.recurring = (v1.items || [])
    .filter((it: any) => it.isFixedCharge)
    .map((it: any) => ({
      id: uid('rec'),
      name: String(it.name),
      type: 'expense' as const,
      amount: Number(it.fixedBillAmount || it.budget) || 0,
      dayOfMonth: Math.min(31, Math.max(1, Number(it.dueDateDay) || 5)),
      envelopeId: itemToEnv.get(String(it.id)),
      active: true,
      remind: true,
    }));

  // ---- presets
  if (Array.isArray(v1.expensePresets)) {
    data.presets = v1.expensePresets.map((p: any) => ({
      id: String(p.id || uid('pre')),
      label: String(p.title || 'Modèle'),
      icon: p.icon || '⭐',
      amount: Number(p.amount) || 0,
      envelopeId: p.itemId ? itemToEnv.get(String(p.itemId)) : undefined,
    }));
  }

  // ---- settings & activity
  data.settings = {
    ...defaultSettings(),
    ...data.settings,
    currency: typeof v1.currency === 'string' ? v1.currency : 'TND',
    userName: (v1.userAccount?.name || '').split(' ')[0] || '',
    onboarded: true,
  };
  data.activity = [
    { id: uid('act'), at: now, text: `Données migrées depuis SmartBudget v1 (${txs.length} opérations, ${Object.keys(data.months).length} mois).` },
    ...((v1.strategyLogs || []) as any[]).slice(0, 100).map((l) => ({ id: String(l.id || uid('act')), at: l.timestamp || now, text: String(l.title || '') })),
  ];
  return normalizeData(data);
}
