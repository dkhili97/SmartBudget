import { Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatBytes } from '../core/format';
import { driveBackupNow } from '../services/backup';
import { isNative, openExternal } from '../services/native';
import { addSnapshot } from '../services/storage';
import { downloadApk, installApk, openInstallPermission, updateState } from '../services/updater';
import { updateSettings } from '../state/actions';
import { closeSheet, flush, store } from '../state/store';
import { Button, RichText, Sheet } from '../ui/kit';
import { App as CapApp } from '@capacitor/app';

type Phase = 'idle' | 'saving' | 'downloading' | 'permission' | 'installing' | 'error';

export function UpdateSheet() {
  const rel = updateState.release;
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [path, setPath] = useState('');
  const [error, setError] = useState('');

  // After granting "install unknown apps", Android returns to the app: retry the install.
  useEffect(() => {
    if (phase !== 'permission' || !path) return;
    const h = CapApp.addListener('resume', async () => {
      const r = await installApk(path).catch(() => 'needs-permission' as const);
      if (r === 'started') setPhase('installing');
    });
    return () => {
      h.then((x) => x.remove());
    };
  }, [phase, path]);

  if (!rel) return null;

  const start = async () => {
    setError('');
    try {
      setPhase('saving');
      flush();
      await addSnapshot(store.get(), `Avant mise à jour v${rel.version}`, 'safety');
      if (store.get().settings.drive.connected) await driveBackupNow(false).catch(() => undefined);
      setPhase('downloading');
      const p = await downloadApk(rel, setProgress);
      setPath(p);
      const r = await installApk(p);
      setPhase(r === 'started' ? 'installing' : 'permission');
    } catch (e: any) {
      setError(e?.message || 'Mise à jour impossible');
      setPhase('error');
    }
  };

  const skip = () => {
    updateSettings({ updates: { skippedVersion: rel.version } });
    closeSheet();
  };

  return (
    <Sheet title={`Nouvelle version ${rel.version}`}>
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <span>Publiée le {new Date(rel.publishedAt).toLocaleDateString('fr-FR')}</span>
        {rel.apkSize ? <span>· {formatBytes(rel.apkSize)}</span> : null}
      </div>
      <div className="mt-3 max-h-[40vh] overflow-y-auto rounded-2xl bg-surface-2 p-4 text-[14px]">
        <RichText text={rel.notes || 'Améliorations et corrections.'} />
      </div>
      <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-2">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        Vos données restent sur le téléphone et une copie de sécurité est faite avant l’installation.
      </p>

      {phase === 'downloading' && (
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-sm">
            <span>Téléchargement…</span>
            <span className="num font-semibold">{Math.round(progress * 100)} %</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
      )}
      {phase === 'permission' && (
        <div className="mt-4 rounded-2xl bg-warn-soft p-4 text-sm">
          Android demande d’autoriser SmartBudget à installer des mises à jour (une seule fois).
          <Button variant="primary" full className="mt-3" onClick={() => openInstallPermission()}>
            Ouvrir l’autorisation
          </Button>
          <Button full className="mt-2" onClick={() => installApk(path).then((r) => r === 'started' && setPhase('installing'))}>
            J’ai autorisé, installer
          </Button>
        </div>
      )}
      {phase === 'installing' && <p className="mt-4 rounded-2xl bg-accent-soft p-4 text-sm">L’installateur Android est ouvert : touchez « Mettre à jour ». L’application redémarrera sur la nouvelle version.</p>}
      {phase === 'error' && <p className="mt-4 rounded-2xl bg-bad-soft p-4 text-sm text-bad">{error}</p>}

      <div className="mt-5 space-y-2">
        {isNative && rel.apkUrl ? (
          (phase === 'idle' || phase === 'error') && (
            <Button variant="primary" full icon={<Download className="h-4 w-4" />} onClick={start}>
              Télécharger et installer
            </Button>
          )
        ) : (
          <Button variant="primary" full icon={<ExternalLink className="h-4 w-4" />} onClick={() => openExternal(rel.pageUrl)}>
            Voir la version sur GitHub
          </Button>
        )}
        {(phase === 'saving' || phase === 'downloading') && <Button full loading disabled>Préparation…</Button>}
        {phase === 'idle' && (
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={closeSheet}>Plus tard</Button>
            <Button variant="ghost" onClick={skip}>
              Ignorer cette version
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
