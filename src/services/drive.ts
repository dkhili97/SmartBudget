// Google Drive backup & restore.
// Android: native Google authorization (GoogleDriveAuth plugin, no password typed in the app).
// Browser: Google Identity Services token client (needs a Web OAuth client id).
// Scope "drive.file": the app only sees the files it created itself.
import type { AppData } from '../core/types';
import { GoogleDriveAuth, isNative } from './native';
import { makeBackup, parseBackup, type BackupFile } from './storage';

const SCOPES = ['https://www.googleapis.com/auth/drive.file'];
const FOLDER_NAME = 'SmartBudget Backups';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

let token: { value: string; at: number } | null = null;

export class DriveError extends Error {
  constructor(message: string, public code: 'cancelled' | 'not-configured' | 'consent' | 'network' | 'auth' | 'other') {
    super(message);
  }
}

function explainNativeError(e: any): DriveError {
  const msg = String(e?.message || e || '');
  const code = String(e?.code || '');
  if (code === 'CANCELED' || /annul|cancel/i.test(msg))
    return new DriveError(
      'Connexion annulée. Si vous n’avez pas fermé la fenêtre Google vous-même, la configuration Google Cloud est incomplète : API Google Drive activée, votre e-mail ajouté comme utilisateur test, client OAuth Android (package com.smartbudget.app + SHA-1). Voir README › Google Drive.',
      'cancelled',
    );
  if (code === 'NEED_CONSENT') return new DriveError('Autorisation Google requise.', 'consent');
  if (code === '10' || /^10:|DEVELOPER_ERROR|developer/i.test(msg))
    return new DriveError('Google refuse l’application : le client OAuth Android (package + empreinte SHA-1) n’est pas configuré. Voir README › Google Drive.', 'not-configured');
  if (/network|7:/i.test(msg)) return new DriveError('Pas de connexion internet.', 'network');
  return new DriveError(msg || 'Connexion Google impossible.', 'other');
}

// ---------- browser fallback (Google Identity Services) ----------
let gisLoaded: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve();
    s.onerror = () => reject(new DriveError('Impossible de charger Google.', 'network'));
    document.head.appendChild(s);
  });
  return gisLoaded;
}

async function webToken(clientId: string | undefined, interactive: boolean): Promise<string> {
  if (!clientId) throw new DriveError('Sur la version web, renseignez un « Client ID Web » Google dans Réglages › Sauvegarde.', 'not-configured');
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = (window as any).google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      prompt: interactive ? '' : 'none',
      callback: (r: any) => (r.error ? reject(new DriveError(r.error_description || r.error, r.error === 'access_denied' ? 'cancelled' : 'auth')) : resolve(r.access_token)),
      error_callback: (r: any) => reject(new DriveError(r?.message || 'Connexion annulée.', 'cancelled')),
    });
    client.requestAccessToken();
  });
}

export async function getToken(interactive: boolean, webClientId?: string, force = false): Promise<string> {
  if (!force && token && Date.now() - token.at < 45 * 60 * 1000) return token.value;
  let value: string;
  if (isNative) {
    try {
      const r = await GoogleDriveAuth.authorize({ scopes: SCOPES, interactive });
      value = r.accessToken;
    } catch (e) {
      throw explainNativeError(e);
    }
  } else value = await webToken(webClientId, interactive);
  token = { value, at: Date.now() };
  return value;
}

export async function disconnect(): Promise<void> {
  if (token && isNative) await GoogleDriveAuth.clearToken({ token: token.value }).catch(() => {});
  if (token && !isNative) (window as any).google?.accounts?.oauth2?.revoke?.(token.value, () => {});
  token = null;
}

async function api(path: string, init: RequestInit = {}, base = DRIVE, retry = true): Promise<Response> {
  if (!token) throw new DriveError('Non connecté à Google Drive.', 'auth');
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token.value}` } });
  } catch {
    throw new DriveError('Pas de connexion internet.', 'network');
  }
  if (res.status === 401 && retry) {
    token = null;
    await getToken(false, undefined, true).catch(() => {
      throw new DriveError('Session Google expirée, reconnectez-vous.', 'auth');
    });
    return api(path, init, base, false);
  }
  if (!res.ok) {
    let msg = `Erreur Drive ${res.status}`;
    try {
      msg = (await res.json())?.error?.message || msg;
    } catch {}
    if (/has not been used|disabled/i.test(msg)) msg = 'L’API Google Drive n’est pas activée dans votre projet Google Cloud.';
    throw new DriveError(msg, 'other');
  }
  return res;
}

export async function whoAmI(): Promise<string | undefined> {
  const r = await api('/about?fields=user(emailAddress)');
  return (await r.json())?.user?.emailAddress;
}

export async function ensureFolder(knownId?: string): Promise<string> {
  if (knownId) {
    try {
      const r = await api(`/files/${knownId}?fields=id,trashed`);
      const j = await r.json();
      if (!j.trashed) return knownId;
    } catch {}
  }
  const q = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${FOLDER_NAME}' and trashed=false`);
  const found = await (await api(`/files?q=${q}&fields=files(id)&spaces=drive`)).json();
  if (found.files?.[0]?.id) return found.files[0].id;
  const created = await (
    await api('/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
    })
  ).json();
  return created.id;
}

export interface DriveBackup {
  id: string;
  name: string;
  createdTime: string;
  size: number;
  transactions?: number;
  appVersion?: string;
  device?: string;
}

export async function listBackups(folderId: string): Promise<DriveBackup[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType='application/json'`);
  const r = await api(`/files?q=${q}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,createdTime,size,appProperties)`);
  const j = await r.json();
  return (j.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    createdTime: f.createdTime,
    size: Number(f.size) || 0,
    transactions: f.appProperties?.tx ? Number(f.appProperties.tx) : undefined,
    appVersion: f.appProperties?.v,
    device: f.appProperties?.device,
  }));
}

export async function uploadBackup(folderId: string, data: AppData): Promise<DriveBackup> {
  const backup: BackupFile = makeBackup(data);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const meta = {
    name: `SmartBudget-${stamp}.json`,
    parents: [folderId],
    mimeType: 'application/json',
    appProperties: { app: 'smartbudget', tx: String(backup.stats.transactions), v: backup.appVersion, device: isNative ? 'android' : 'web' },
  };
  const boundary = `sb${Date.now()}`;
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(backup)}\r\n--${boundary}--`;
  const r = await api(
    '/files?uploadType=multipart&fields=id,name,createdTime,size',
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body },
    UPLOAD,
  );
  const f = await r.json();
  return { id: f.id, name: f.name, createdTime: f.createdTime, size: Number(f.size) || 0, transactions: backup.stats.transactions };
}

export async function downloadBackup(id: string): Promise<AppData> {
  const r = await api(`/files/${id}?alt=media`);
  return parseBackup(await r.text());
}

export async function deleteBackup(id: string): Promise<void> {
  await api(`/files/${id}`, { method: 'DELETE' });
}

export async function pruneBackups(folderId: string, keep: number): Promise<number> {
  const list = await listBackups(folderId);
  const extra = list.slice(Math.max(1, keep));
  for (const f of extra) await deleteBackup(f.id).catch(() => {});
  return extra.length;
}
