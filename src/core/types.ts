// SmartBudget v2 data model.
// One ledger of dated transactions shared by every month; month plans only hold
// income + per-envelope allocations. Everything else (spent, remaining, rollover,
// balances, goal progress, bill status) is derived by the engine.

export const SCHEMA_VERSION = 2;

export type Group = 'needs' | 'wants' | 'savings';
export type TxType = 'expense' | 'income' | 'transfer';
export type AccountKind = 'checking' | 'savings' | 'cash' | 'card' | 'investment' | 'other';
export type StrategyId = 'balanced' | 'saver' | 'comfort' | 'custom';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface Ratios {
  needs: number; // percent 0..100
  wants: number;
  savings: number;
}

export interface Envelope {
  id: string;
  name: string;
  group: Group;
  icon: string; // emoji
  /** Carry unspent (or overspent) amount into next month. */
  rollover: boolean;
  order: number;
  archived?: boolean;
}

export interface MonthPlan {
  income: number;
  strategy: StrategyId;
  ratios: Ratios;
  /** envelopeId -> amount allocated this month */
  allocations: Record<string, number>;
  note?: string;
}

export interface Transaction {
  id: string;
  type: TxType;
  amount: number; // always positive
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  desc: string;
  envelopeId?: string; // expense category, or refund target for income
  accountId?: string; // source account (expense/transfer) or destination (income)
  toAccountId?: string; // transfer destination
  goalId?: string; // contribution to a goal
  recurringId?: string; // payment of a recurring bill
  notes?: string;
  source?: 'manual' | 'quick' | 'ai' | 'receipt' | 'recurring' | 'import';
  createdAt: string;
  updatedAt: string;
}

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  icon: string;
  openingBalance: number;
  excludeFromTotal?: boolean;
  archived?: boolean;
}

export interface Recurring {
  id: string;
  name: string;
  type: 'expense' | 'income';
  amount: number;
  dayOfMonth: number; // 1..31
  envelopeId?: string;
  accountId?: string;
  active: boolean;
  remind: boolean;
}

export interface Goal {
  id: string;
  name: string;
  icon: string;
  target: number;
  /** Amount already saved before tracking in the app (or manual adjustments). */
  startAmount: number;
  deadline?: string; // YYYY-MM-DD
  monthly?: number; // planned monthly contribution
  createdAt: string;
  archived?: boolean;
}

export interface Preset {
  id: string;
  label: string;
  icon: string;
  amount: number;
  envelopeId?: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  text: string;
}

export interface AiSettings {
  apiKey: string;
  model: string; // '' = auto
  enabled: boolean;
}

export interface DriveSettings {
  connected: boolean;
  email?: string;
  folderId?: string;
  autoBackup: boolean;
  lastBackupAt?: string;
  keep: number;
  webClientId?: string; // only for the browser version
}

export interface UpdateSettings {
  repo: string; // owner/name
  autoCheck: boolean;
  lastCheckAt?: string;
  skippedVersion?: string;
}

export interface ReminderSettings {
  daily: boolean;
  time: string; // HH:mm
  bills: boolean;
}

export interface Settings {
  userName: string;
  currency: string;
  locale: string;
  theme: ThemeMode;
  defaultAccountId?: string;
  ai: AiSettings;
  drive: DriveSettings;
  updates: UpdateSettings;
  reminders: ReminderSettings;
  onboarded: boolean;
  hideAmounts: boolean;
}

export interface AiReviewCache {
  key: string; // fingerprint of the data reviewed
  at: string;
  review: MonthReview;
}

export interface MonthReview {
  headline: string;
  summary: string;
  wins: string[];
  watch: string[];
  tips: string[];
}

export interface AppData {
  schemaVersion: number;
  settings: Settings;
  envelopes: Envelope[];
  months: Record<string, MonthPlan>; // key YYYY-MM
  transactions: Transaction[];
  accounts: Account[];
  recurring: Recurring[];
  goals: Goal[];
  presets: Preset[];
  activity: ActivityEntry[];
  aiReviews: Record<string, AiReviewCache>;
  updatedAt: string;
}
