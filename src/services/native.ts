// Bridges to Capacitor + the two custom Android plugins shipped in /android
// (AppUpdater and GoogleDriveAuth). Every function degrades gracefully on the web.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'android' | 'web' | 'ios'

// ---------------------------------------------------------------------------
// Custom plugins
// ---------------------------------------------------------------------------

export interface AppUpdaterPlugin {
  getInfo(): Promise<{ versionName: string; versionCode: number; canInstall: boolean; sdk: number }>;
  download(opts: { url: string; fileName: string }): Promise<{ path: string; size: number }>;
  install(opts: { path: string }): Promise<{ started: boolean; needsPermission?: boolean }>;
  openInstallSettings(): Promise<void>;
  addListener(event: 'downloadProgress', cb: (e: { progress: number; downloaded: number; total: number }) => void): Promise<PluginListenerHandle>;
}

export interface GoogleDriveAuthPlugin {
  authorize(opts: { scopes: string[]; interactive: boolean }): Promise<{ accessToken: string; grantedScopes: string[] }>;
  clearToken(opts: { token: string }): Promise<void>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater');
export const GoogleDriveAuth = registerPlugin<GoogleDriveAuthPlugin>('GoogleDriveAuth');

// ---------------------------------------------------------------------------
// Files: export (share sheet on Android, download on web) & import
// ---------------------------------------------------------------------------

export async function exportTextFile(fileName: string, content: string, mime: string): Promise<'shared' | 'downloaded'> {
  if (isNative) {
    const res = await Filesystem.writeFile({ path: fileName, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: fileName, url: res.uri, dialogTitle: 'Enregistrer ou partager' });
    return 'shared';
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}

export function pickFile(accept: string, capture?: 'environment'): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (capture) input.setAttribute('capture', capture);
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function readFileAsText(file: File): Promise<string> {
  return file.text();
}

/** Downscales a photo (receipts) to keep AI requests small and fast. */
export async function imageToBase64(file: File, maxSide = 1280): Promise<{ base64: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  return { base64: dataUrl.split(',')[1], mime: 'image/jpeg' };
}

export function openExternal(url: string) {
  window.open(url, '_blank', 'noopener');
}
