// Auto-update from GitHub Releases.
// Flow: GitHub Actions builds a signed APK for each new version pushed to main and
// publishes it as a Release (tag vX.Y.Z). The app compares that tag with its own
// version, shows the release notes, downloads the APK and opens the Android installer.
import { compareVersions } from '../core/util';
import { AppUpdater, isNative } from './native';

export interface ReleaseInfo {
  version: string; // "2.1.0"
  tag: string;
  name: string;
  notes: string;
  publishedAt: string;
  apkUrl?: string;
  apkName?: string;
  apkSize?: number;
  pageUrl: string;
}

export async function installedVersion(): Promise<string> {
  if (isNative) {
    try {
      return (await AppUpdater.getInfo()).versionName || __APP_VERSION__;
    } catch {}
  }
  return __APP_VERSION__;
}

export async function fetchLatestRelease(repo: string): Promise<ReleaseInfo | null> {
  const clean = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(clean)) throw new Error('Dépôt GitHub invalide (format attendu : utilisateur/depot).');
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${clean}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
  } catch {
    throw new Error('Pas de connexion internet.');
  }
  if (res.status === 404) return null; // no release yet (or private repository)
  if (res.status === 403) throw new Error('Limite GitHub atteinte, réessayez plus tard.');
  if (!res.ok) throw new Error(`GitHub a répondu ${res.status}.`);
  const j = await res.json();
  const apk = (j.assets || []).find((a: any) => /\.apk$/i.test(a.name));
  return {
    version: String(j.tag_name || '').replace(/^v/i, ''),
    tag: j.tag_name,
    name: j.name || j.tag_name,
    notes: j.body || '',
    publishedAt: j.published_at,
    apkUrl: apk?.browser_download_url,
    apkName: apk?.name,
    apkSize: apk?.size,
    pageUrl: j.html_url,
  };
}

/** Release found by the startup check, shown by the update sheet. */
export const updateState: { release: ReleaseInfo | null } = { release: null };

export interface UpdateCheck {
  current: string;
  latest: ReleaseInfo | null;
  available: boolean;
}

export async function checkForUpdate(repo: string): Promise<UpdateCheck> {
  const [current, latest] = await Promise.all([installedVersion(), fetchLatestRelease(repo)]);
  return { current, latest, available: !!latest && compareVersions(latest.version, current) > 0 };
}

export async function downloadApk(rel: ReleaseInfo, onProgress: (p: number) => void): Promise<string> {
  if (!rel.apkUrl) throw new Error('Aucun fichier APK dans cette version.');
  const handle = await AppUpdater.addListener('downloadProgress', (e) => onProgress(e.progress));
  try {
    const r = await AppUpdater.download({ url: rel.apkUrl, fileName: rel.apkName || `SmartBudget-${rel.version}.apk` });
    return r.path;
  } finally {
    handle.remove();
  }
}

export async function installApk(path: string): Promise<'started' | 'needs-permission'> {
  const r = await AppUpdater.install({ path });
  return r.needsPermission ? 'needs-permission' : 'started';
}

export function openInstallPermission() {
  return AppUpdater.openInstallSettings();
}
