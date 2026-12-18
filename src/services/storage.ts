// Persistence: main data in localStorage (synchronous, small), snapshots in IndexedDB.
import { emptyData, normalizeData } from '../core/defaults';
import { isV1Data, migrateV1, V1_STORAGE_KEY } from '../core/migrate';
import type { AppData } from '../core/types';
import { today } from '../core/util';

export const DATA_KEY = 'smartbudget.data.v2';

export interface LoadResult {
  data: AppData;
  migratedFromV1: boolean;
  v1Raw?: unknown;
}

export function loadData(): LoadResult {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) return { data: normalizeData(JSON.parse(raw)), migratedFromV1: false };
  } catch (e) {
    console.error('Données principales illisibles', e);
  }
  try {
    const v1raw = localStorage.getItem(V1_STORAGE_KEY);
    if (v1raw) {
      const v1 = JSON.parse(v1raw);
      if (isV1Data(v1)) {
        const data = migrateV1(v1);
        saveData(data);
        return { data, migratedFromV1: true, v1Raw: v1 };
      }
    }
  } catch (e) {
    console.error('Migration v1 impossible', e);
  }
  return { data: emptyData(), migratedFromV1: false };
}

export function saveData(data: AppData): boolean {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    console.error('Sauvegarde locale impossible', e);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Backup file format
// ---------------------------------------------------------------------------

export interface BackupFile {
  app: 'SmartBudget';
  format: 1;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  stats: { transactions: number; months: number; goals: number };
  data: AppData;
}

/** Secrets (API keys) never leave the device. */
export function stripSecrets(data: AppData): AppData {
  return {
    ...data,
    settings: {
      ...data.settings,
      ai: { ...data.settings.ai, apiKey: '' },
      drive: { ...data.settings.drive, connected: false, email: undefined, folderId: undefined },
    },
  };
}

export function makeBackup(data: AppData): BackupFile {
  return {
    app: 'SmartBudget',
    format: 1,
    schemaVersion: data.schemaVersion,
    appVersion: __APP_VERSION__,
    exportedAt: new Date().toISOString(),
    stats: { transactions: data.transactions.length, months: Object.keys(data.months).length, goals: data.goals.length },
    data: stripSecrets(data),
  };
}

/** Accepts a v2 backup file, a raw v2 AppData object, or a v1 JSON export. */
export function parseBackup(text: string): AppData {
  let obj: any;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('Fichier illisible : ce n’est pas un JSON valide.');
  }
  if (obj?.app === 'SmartBudget' && obj.data) return normalizeData(obj.data);
  if (obj && Array.isArray(obj.envelopes) && Array.isArray(obj.transactions)) return normalizeData(obj);
  if (isV1Data(obj)) return migrateV1(obj);
  throw new Error('Ce fichier n’est pas une sauvegarde SmartBudget.');
}

/** Keeps device-only settings (AI key, Drive link, theme) when restoring someone's backup. */
export function mergeDeviceSettings(restored: AppData, current: AppData): AppData {
  return {
    ...restored,
    settings: {
      ...restored.settings,
      ai: { ...restored.settings.ai, apiKey: current.settings.ai.apiKey || restored.settings.ai.apiKey },
      drive: { ...current.settings.drive },
      updates: { ...restored.settings.updates, skippedVersion: current.settings.updates.skippedVersion },
      onboarded: true,
    },
  };
}

// ---------------------------------------------------------------------------
// Local snapshots (IndexedDB)
// ---------------------------------------------------------------------------

export interface Snapshot {
  id: string;
  at: string;
  label: string;
  kind: 'auto' | 'manual' | 'safety';
  stats: BackupFile['stats'];
  data: AppData;
}

const DB_NAME = 'smartbudget';
const STORE = 'snapshots';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listSnapshots(): Promise<Snapshot[]> {
  try {
    const all = await tx<Snapshot[]>('readonly', (s) => s.getAll());
    return all.sort((a, b) => b.at.localeCompare(a.at));
  } catch {
    return [];
  }
}

export async function addSnapshot(data: AppData, label: string, kind: Snapshot['kind'] = 'manual'): Promise<void> {
  const snap: Snapshot = {
    id: `snap_${Date.now()}`,
    at: new Date().toISOString(),
    label,
    kind,
    stats: { transactions: data.transactions.length, months: Object.keys(data.months).length, goals: data.goals.length },
    data,
  };
  try {
    await tx('readwrite', (s) => s.put(snap));
    await pruneSnapshots();
  } catch (e) {
    console.warn('Snapshot impossible', e);
  }
}

export async function deleteSnapshot(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

/** Keeps 14 automatic + 10 manual + 10 safety snapshots. */
async function pruneSnapshots(): Promise<void> {
  const all = await listSnapshots();
  const limits: Record<Snapshot['kind'], number> = { auto: 14, manual: 10, safety: 10 };
  const count: Record<string, number> = {};
  for (const s of all) {
    count[s.kind] = (count[s.kind] || 0) + 1;
    if (count[s.kind] > limits[s.kind]) await deleteSnapshot(s.id);
  }
}

/** One automatic snapshot per day, taken at most once. */
export async function dailySnapshot(data: AppData): Promise<boolean> {
  const all = await listSnapshots();
  const last = all.find((s) => s.kind === 'auto');
  if (last && last.at.slice(0, 10) === today()) return false;
  if (!data.transactions.length && !Object.keys(data.months).length) return false;
  await addSnapshot(data, 'Sauvegarde quotidienne', 'auto');
  return true;
}
