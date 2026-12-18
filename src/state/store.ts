// Tiny external store: immutable AppData, persisted with a short debounce,
// one-level undo for destructive actions.
import { useSyncExternalStore } from 'react';
import type { AppData } from '../core/types';
import { currentMonth, uid } from '../core/util';
import { loadData, saveData } from '../services/storage';

type Listener = () => void;

const initial = loadData();
let state: AppData = initial.data;
let undoState: { data: AppData; label: string } | null = null;
const listeners = new Set<Listener>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const bootInfo = { migratedFromV1: initial.migratedFromV1, v1Raw: initial.v1Raw };

function emit() {
  for (const l of listeners) l();
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}

export function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveData(state);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
}

export interface UpdateOptions {
  /** Adds a line to the activity journal. */
  log?: string;
  /** Keeps the previous state so the action can be undone. */
  undoable?: string;
}

export const store = {
  get: (): AppData => state,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  update(fn: (d: AppData) => AppData, opts: UpdateOptions = {}) {
    const prev = state;
    let next = fn(prev);
    if (next === prev) return;
    if (opts.log) {
      next = { ...next, activity: [{ id: uid('act'), at: new Date().toISOString(), text: opts.log }, ...next.activity].slice(0, 300) };
    }
    next = { ...next, updatedAt: new Date().toISOString() };
    undoState = opts.undoable ? { data: prev, label: opts.undoable } : undoState;
    state = next;
    scheduleSave();
    emit();
  },
  replace(data: AppData) {
    undoState = { data: state, label: 'Restauration' };
    state = data;
    flush();
    emit();
  },
  undo(): boolean {
    if (!undoState) return false;
    state = { ...undoState.data, updatedAt: new Date().toISOString() };
    undoState = null;
    scheduleSave();
    emit();
    return true;
  },
};

export function useData(): AppData {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

// ---------------------------------------------------------------------------
// UI state (not persisted)
// ---------------------------------------------------------------------------

export type Tab = 'home' | 'activity' | 'budget' | 'goals' | 'insights';

export interface Toast {
  id: string;
  text: string;
  tone?: 'ok' | 'error' | 'info';
  action?: { label: string; run: () => void };
}

export type SheetSpec =
  | { kind: 'tx'; txId?: string; preset?: Partial<import('../core/types').Transaction>; mode?: 'expense' | 'income' | 'transfer' }
  | { kind: 'quick' }
  | { kind: 'envelope'; envelopeId?: string; group?: import('../core/types').Group }
  | { kind: 'envelope-detail'; envelopeId: string }
  | { kind: 'move'; toEnvelopeId?: string; fromEnvelopeId?: string; amount?: number }
  | { kind: 'account'; accountId?: string }
  | { kind: 'goal'; goalId?: string }
  | { kind: 'contribute'; goalId: string }
  | { kind: 'recurring'; recurringId?: string; preset?: Partial<import('../core/types').Recurring> }
  | { kind: 'plan' }
  | { kind: 'settings'; page?: 'main' | 'ai' | 'backup' | 'updates' | 'appearance' | 'reminders' | 'data' | 'about' }
  | { kind: 'assistant'; prompt?: string }
  | { kind: 'receipt' }
  | { kind: 'update' }
  | { kind: 'months' };

interface UiState {
  tab: Tab;
  month: string;
  sheets: SheetSpec[];
  toasts: Toast[];
}

let ui: UiState = {
  tab: 'home',
  month: currentMonth(),
  sheets: [],
  toasts: [],
};
const uiListeners = new Set<Listener>();

export const uiStore = {
  get: () => ui,
  subscribe(l: Listener) {
    uiListeners.add(l);
    return () => uiListeners.delete(l);
  },
  set(patch: Partial<UiState>) {
    ui = { ...ui, ...patch };
    for (const l of uiListeners) l();
  },
};

export function useUi(): UiState {
  return useSyncExternalStore(uiStore.subscribe, uiStore.get, uiStore.get);
}

export function openSheet(spec: SheetSpec) {
  uiStore.set({ sheets: [...ui.sheets, spec] });
}

export function closeSheet() {
  uiStore.set({ sheets: ui.sheets.slice(0, -1) });
}

export function closeAllSheets() {
  uiStore.set({ sheets: [] });
}

export function setTab(tab: Tab) {
  uiStore.set({ tab, sheets: [] });
}

export function setMonth(month: string) {
  uiStore.set({ month });
}

export function toast(text: string, opts: Omit<Toast, 'id' | 'text'> = {}) {
  const t: Toast = { id: uid('t'), text, ...opts };
  uiStore.set({ toasts: [...ui.toasts.slice(-2), t] });
  setTimeout(() => uiStore.set({ toasts: ui.toasts.filter((x) => x.id !== t.id) }), opts.action ? 6000 : 3200);
}

export function toastUndo(text: string) {
  toast(text, {
    action: {
      label: 'Annuler',
      run: () => {
        if (store.undo()) toast('Action annulée');
      },
    },
  });
}
