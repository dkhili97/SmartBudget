// Orchestrates local snapshots, file export/import and Google Drive backups.
import type { AppData } from '../core/types';
import { today } from '../core/util';
import { updateSettings } from '../state/actions';
import { store, toast } from '../state/store';
import * as drive from './drive';
import { exportTextFile, pickFile } from './native';
import { addSnapshot, makeBackup, mergeDeviceSettings, parseBackup } from './storage';

export async function connectDrive(): Promise<string | undefined> {
  const s = store.get().settings.drive;
  await drive.getToken(true, s.webClientId, true);
  const email = await drive.whoAmI().catch(() => undefined);
  const folderId = await drive.ensureFolder(s.folderId);
  updateSettings({ drive: { connected: true, email, folderId } });
  return email;
}

export async function disconnectDrive() {
  await drive.disconnect();
  updateSettings({ drive: { connected: false, email: undefined, folderId: undefined } });
}

async function ready(interactive: boolean): Promise<string> {
  const s = store.get().settings.drive;
  await drive.getToken(interactive, s.webClientId);
  const folderId = await drive.ensureFolder(s.folderId);
  if (folderId !== s.folderId) updateSettings({ drive: { folderId } });
  return folderId;
}

export async function driveBackupNow(interactive = true): Promise<drive.DriveBackup> {
  const folderId = await ready(interactive);
  const d = store.get();
  const file = await drive.uploadBackup(folderId, d);
  updateSettings({ drive: { lastBackupAt: new Date().toISOString(), connected: true } });
  await drive.pruneBackups(folderId, d.settings.drive.keep || 20).catch(() => 0);
  return file;
}

export async function driveList(interactive = true): Promise<drive.DriveBackup[]> {
  const folderId = await ready(interactive);
  return drive.listBackups(folderId);
}

export async function driveRestore(id: string): Promise<AppData> {
  await ready(true);
  const restored = await drive.downloadBackup(id);
  await restoreData(restored, 'Avant restauration Google Drive');
  return restored;
}

export async function driveDelete(id: string) {
  await ready(true);
  await drive.deleteBackup(id);
}

/** Runs silently at most once a day when Drive is connected and something changed. */
export async function autoDriveBackupIfDue(): Promise<boolean> {
  const d = store.get();
  const s = d.settings.drive;
  if (!s.connected || !s.autoBackup) return false;
  if (s.lastBackupAt && s.lastBackupAt.slice(0, 10) === today()) return false;
  if (s.lastBackupAt && d.updatedAt <= s.lastBackupAt) return false;
  try {
    await driveBackupNow(false);
    return true;
  } catch (e) {
    console.warn('Sauvegarde Drive auto ignorée:', e);
    return false;
  }
}

export async function restoreData(data: AppData, safetyLabel: string) {
  await addSnapshot(store.get(), safetyLabel, 'safety');
  store.replace(mergeDeviceSettings(data, store.get()));
}

// ---------- local file ----------

export async function exportBackupFile() {
  const d = store.get();
  const name = `SmartBudget-sauvegarde-${today()}.json`;
  const how = await exportTextFile(name, JSON.stringify(makeBackup(d), null, 1), 'application/json');
  toast(how === 'shared' ? 'Choisissez où enregistrer la sauvegarde' : 'Sauvegarde téléchargée');
}

export async function importBackupFile(): Promise<AppData | null> {
  const file = await pickFile('application/json,.json');
  if (!file) return null;
  return parseBackup(await file.text());
}

export function exportCsv(fromDate?: string, toDate?: string) {
  const d = store.get();
  const env = new Map(d.envelopes.map((e) => [e.id, e.name]));
  const acc = new Map(d.accounts.map((a) => [a.id, a.name]));
  const goal = new Map(d.goals.map((g) => [g.id, g.name]));
  const esc = (s: unknown) => {
    const v = String(s ?? '');
    return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const rows = [['Date', 'Heure', 'Type', 'Description', 'Montant', 'Enveloppe', 'Compte', 'Vers compte', 'Objectif', 'Notes']];
  for (const t of [...d.transactions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (fromDate && t.date < fromDate) continue;
    if (toDate && t.date > toDate) continue;
    const signed = t.type === 'expense' ? -t.amount : t.amount;
    rows.push([
      t.date,
      t.time || '',
      t.type === 'expense' ? 'Dépense' : t.type === 'income' ? 'Revenu' : 'Virement',
      t.desc,
      String(signed).replace('.', ','),
      env.get(t.envelopeId || '') || '',
      acc.get(t.accountId || '') || '',
      acc.get(t.toAccountId || '') || '',
      goal.get(t.goalId || '') || '',
      t.notes || '',
    ]);
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(';')).join('\n');
  return exportTextFile(`SmartBudget-operations-${today()}.csv`, csv, 'text/csv');
}
