import {
  Account,
  AppData,
  Envelope,
  Group,
  Ratios,
  SCHEMA_VERSION,
  Settings,
  StrategyId,
} from './types';

export const DEFAULT_REPO = 'dkhili97/SmartBudget';

export const STRATEGIES: Record<Exclude<StrategyId, 'custom'>, { label: string; hint: string; ratios: Ratios }> = {
  balanced: { label: 'Équilibré', hint: '50 / 30 / 20 — la règle classique', ratios: { needs: 50, wants: 30, savings: 20 } },
  saver: { label: 'Épargnant', hint: '40 / 20 / 40 — accélérer un projet', ratios: { needs: 40, wants: 20, savings: 40 } },
  comfort: { label: 'Confort', hint: '55 / 35 / 10 — mois chargé', ratios: { needs: 55, wants: 35, savings: 10 } },
};

export function ratiosFor(strategy: StrategyId, custom?: Ratios): Ratios {
  if (strategy === 'custom') return custom ?? STRATEGIES.balanced.ratios;
  return STRATEGIES[strategy]?.ratios ?? STRATEGIES.balanced.ratios;
}

export const GROUPS: Record<Group, { label: string; short: string; color: string; desc: string }> = {
  needs: { label: 'Besoins', short: 'Besoins', color: 'var(--needs)', desc: 'Loyer, factures, courses, transport' },
  wants: { label: 'Envies', short: 'Envies', color: 'var(--wants)', desc: 'Sorties, loisirs, shopping' },
  savings: { label: 'Épargne', short: 'Épargne', color: 'var(--savings)', desc: 'Fonds d’urgence, projets' },
};

export const GROUP_ORDER: Group[] = ['needs', 'wants', 'savings'];

export const CURRENCIES = [
  { code: 'TND', label: 'Dinar tunisien' },
  { code: 'EUR', label: 'Euro' },
  { code: 'USD', label: 'Dollar US' },
  { code: 'MAD', label: 'Dirham marocain' },
  { code: 'DZD', label: 'Dinar algérien' },
  { code: 'CAD', label: 'Dollar canadien' },
  { code: 'GBP', label: 'Livre sterling' },
  { code: 'CHF', label: 'Franc suisse' },
  { code: 'SAR', label: 'Riyal saoudien' },
  { code: 'AED', label: 'Dirham émirati' },
];

export const ACCOUNT_KINDS = {
  checking: { label: 'Compte courant', icon: '🏦' },
  savings: { label: 'Épargne', icon: '💰' },
  cash: { label: 'Espèces', icon: '💵' },
  card: { label: 'Carte', icon: '💳' },
  investment: { label: 'Placement', icon: '📈' },
  other: { label: 'Autre', icon: '👛' },
} as const;

const DEFAULT_ENVELOPES: Array<Omit<Envelope, 'order'>> = [
  { id: 'env_rent', name: 'Loyer & logement', group: 'needs', icon: '🏠', rollover: false },
  { id: 'env_bills', name: 'Factures (STEG, SONEDE, internet)', group: 'needs', icon: '💡', rollover: true },
  { id: 'env_food', name: 'Courses & alimentation', group: 'needs', icon: '🛒', rollover: false },
  { id: 'env_transport', name: 'Transport & carburant', group: 'needs', icon: '🚕', rollover: false },
  { id: 'env_health', name: 'Santé', group: 'needs', icon: '💊', rollover: true },
  { id: 'env_dining', name: 'Café & restaurants', group: 'wants', icon: '☕', rollover: false },
  { id: 'env_fun', name: 'Loisirs & abonnements', group: 'wants', icon: '🎬', rollover: false },
  { id: 'env_shopping', name: 'Shopping', group: 'wants', icon: '🛍️', rollover: false },
  { id: 'env_emergency', name: 'Fonds d’urgence', group: 'savings', icon: '🛟', rollover: true },
  { id: 'env_projects', name: 'Projets & objectifs', group: 'savings', icon: '🎯', rollover: true },
];

/** Default split of each group's target between its envelopes (fractions). */
const DEFAULT_SPLIT: Record<string, number> = {
  env_rent: 0.5,
  env_bills: 0.15,
  env_food: 0.22,
  env_transport: 0.09,
  env_health: 0.04,
  env_dining: 0.4,
  env_fun: 0.3,
  env_shopping: 0.3,
  env_emergency: 0.5,
  env_projects: 0.5,
};

export function defaultEnvelopes(): Envelope[] {
  return DEFAULT_ENVELOPES.map((e, i) => ({ ...e, order: i }));
}

export function suggestAllocations(income: number, ratios: Ratios, envelopes: Envelope[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of GROUP_ORDER) {
    const list = envelopes.filter((e) => e.group === g && !e.archived);
    if (!list.length) continue;
    const target = (income * ratios[g]) / 100;
    const known = list.reduce((s, e) => s + (DEFAULT_SPLIT[e.id] ?? 0), 0);
    for (const e of list) {
      const share = known > 0 && DEFAULT_SPLIT[e.id] !== undefined ? DEFAULT_SPLIT[e.id] / known : 1 / list.length;
      out[e.id] = Math.round(target * share);
    }
  }
  return out;
}

export function defaultAccounts(): Account[] {
  return [
    { id: 'acc_main', name: 'Compte courant', kind: 'checking', icon: '🏦', openingBalance: 0 },
    { id: 'acc_cash', name: 'Espèces', kind: 'cash', icon: '💵', openingBalance: 0 },
  ];
}

export function defaultSettings(): Settings {
  return {
    userName: '',
    currency: 'TND',
    locale: 'fr-FR',
    theme: 'system',
    defaultAccountId: 'acc_main',
    ai: { apiKey: '', model: '', enabled: true },
    drive: { connected: false, autoBackup: true, keep: 20 },
    updates: { repo: DEFAULT_REPO, autoCheck: true },
    reminders: { daily: false, time: '20:30', bills: true },
    onboarded: false,
    hideAmounts: false,
  };
}

export function emptyData(): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: defaultSettings(),
    envelopes: defaultEnvelopes(),
    months: {},
    transactions: [],
    accounts: defaultAccounts(),
    recurring: [],
    goals: [],
    presets: [
      { id: 'pre_coffee', label: 'Café', icon: '☕', amount: 2.5, envelopeId: 'env_dining' },
      { id: 'pre_bread', label: 'Pain', icon: '🥖', amount: 0.6, envelopeId: 'env_food' },
      { id: 'pre_taxi', label: 'Taxi', icon: '🚕', amount: 7, envelopeId: 'env_transport' },
    ],
    activity: [],
    aiReviews: {},
    updatedAt: new Date().toISOString(),
  };
}

/** Repairs any partially-valid object into a complete AppData (used on load and restore). */
export function normalizeData(input: Partial<AppData> | null | undefined): AppData {
  const base = emptyData();
  if (!input || typeof input !== 'object') return base;
  const s = (input.settings || {}) as Partial<Settings>;
  const settings: Settings = {
    ...base.settings,
    ...s,
    ai: { ...base.settings.ai, ...(s.ai || {}) },
    drive: { ...base.settings.drive, ...(s.drive || {}) },
    updates: { ...base.settings.updates, ...(s.updates || {}) },
    reminders: { ...base.settings.reminders, ...(s.reminders || {}) },
  };
  if (!settings.updates.repo) settings.updates.repo = DEFAULT_REPO;
  const arr = <T,>(v: unknown, fallback: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fallback);
  const transactions = arr(input.transactions, [] as AppData['transactions']).filter(
    (t) => t && typeof t.amount === 'number' && isFinite(t.amount) && typeof t.date === 'string',
  );
  return {
    schemaVersion: SCHEMA_VERSION,
    settings,
    envelopes: arr(input.envelopes, base.envelopes),
    months: input.months && typeof input.months === 'object' ? input.months : {},
    transactions,
    accounts: arr(input.accounts, base.accounts),
    recurring: arr(input.recurring, []),
    goals: arr(input.goals, []),
    presets: arr(input.presets, base.presets),
    activity: arr(input.activity, []).slice(0, 300),
    aiReviews: input.aiReviews && typeof input.aiReviews === 'object' ? input.aiReviews : {},
    updatedAt: input.updatedAt || new Date().toISOString(),
  };
}
