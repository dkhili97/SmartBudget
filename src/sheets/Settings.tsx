import {
  Bell,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { CURRENCIES, emptyData } from '../core/defaults';
import { formatBytes, relativeTime } from '../core/format';
import type { ThemeMode } from '../core/types';
import { aiReady } from '../services/ai';
import {
  connectDrive,
  disconnectDrive,
  driveBackupNow,
  driveDelete,
  driveList,
  driveRestore,
  exportBackupFile,
  exportCsv,
  importBackupFile,
  restoreData,
} from '../services/backup';
import type { DriveBackup } from '../services/drive';
import { listModels, pickDefaultModel, type GeminiModel } from '../services/gemini';
import { isNative, openExternal } from '../services/native';
import { ensurePermission, syncReminders } from '../services/notifications';
import { addSnapshot, deleteSnapshot, listSnapshots, type Snapshot } from '../services/storage';
import { checkForUpdate, updateState } from '../services/updater';
import { eraseAllData, updateSettings } from '../state/actions';
import { closeSheet, openSheet, store, toast, uiStore, useData } from '../state/store';
import { Button, confirmDialog, Label, Segmented, Select, Sheet, Spinner, TextInput, Toggle } from '../ui/kit';
import { LogoMark } from '../ui/Logo';

type Page = 'main' | 'ai' | 'backup' | 'updates' | 'appearance' | 'reminders' | 'data' | 'about';

const TITLES: Record<Page, string> = {
  main: 'Réglages',
  ai: 'Intelligence artificielle',
  backup: 'Sauvegarde & restauration',
  updates: 'Mises à jour',
  appearance: 'Apparence & devise',
  reminders: 'Rappels',
  data: 'Données',
  about: 'À propos',
};

export function SettingsSheet({ page: initial = 'main' }: { page?: Page }) {
  const [page, setPage] = useState<Page>(initial);
  return (
    <Sheet
      tall
      title={
        page === 'main' ? (
          TITLES.main
        ) : (
          <button type="button" onClick={() => setPage('main')} className="-ml-1 flex items-center gap-1">
            <ChevronLeft className="h-5 w-5" />
            {TITLES[page]}
          </button>
        )
      }
    >
      {page === 'main' && <MainPage go={setPage} />}
      {page === 'ai' && <AiPage />}
      {page === 'backup' && <BackupPage />}
      {page === 'updates' && <UpdatesPage />}
      {page === 'appearance' && <AppearancePage />}
      {page === 'reminders' && <RemindersPage />}
      {page === 'data' && <DataPage />}
      {page === 'about' && <AboutPage />}
    </Sheet>
  );
}

function Row({ icon, label, value, onClick }: { icon: ReactNode; label: string; value?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-surface-2/60">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-ink-2">{icon}</span>
      <span className="flex-1 font-medium">{label}</span>
      {value && <span className="max-w-[45%] truncate text-sm text-muted">{value}</span>}
      <ChevronRight className="h-4 w-4 text-muted" />
    </button>
  );
}

function MainPage({ go }: { go: (p: Page) => void }) {
  const d = useData();
  const s = d.settings;
  return (
    <div className="pt-1">
      <Label>Prénom</Label>
      <TextInput value={s.userName} onChange={(e) => updateSettings({ userName: e.target.value })} placeholder="Votre prénom" />
      <div className="card mt-5 divide-y divide-line overflow-hidden">
        <Row icon={<Sparkles className="h-4 w-4" />} label="Intelligence artificielle" value={aiReady(d) ? 'Gemini activé' : 'Désactivée'} onClick={() => go('ai')} />
        <Row icon={<CloudUpload className="h-4 w-4" />} label="Sauvegarde & restauration" value={s.drive.connected ? s.drive.email || 'Drive connecté' : 'Locale'} onClick={() => go('backup')} />
        <Row icon={<RefreshCw className="h-4 w-4" />} label="Mises à jour" value={`v${__APP_VERSION__}`} onClick={() => go('updates')} />
        <Row icon={<Bell className="h-4 w-4" />} label="Rappels" value={s.reminders.daily ? s.reminders.time : s.reminders.bills ? 'Échéances' : 'Aucun'} onClick={() => go('reminders')} />
        <Row icon={<Palette className="h-4 w-4" />} label="Apparence & devise" value={s.currency} onClick={() => go('appearance')} />
        <Row icon={<Database className="h-4 w-4" />} label="Données" onClick={() => go('data')} />
        <Row icon={<Info className="h-4 w-4" />} label="À propos" onClick={() => go('about')} />
      </div>
      <Toggle checked={s.hideAmounts} onChange={(v) => updateSettings({ hideAmounts: v })} label="Masquer les montants" hint="Pour consulter l’app en public" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

function AiPage() {
  const d = useData();
  const ai = d.settings.ai;
  const [key, setKey] = useState(ai.apiKey);
  const [show, setShow] = useState(false);
  const [models, setModels] = useState<GeminiModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const test = async (k = key) => {
    setBusy(true);
    setStatus(null);
    try {
      const list = await listModels(k.trim());
      setModels(list);
      const model = ai.model && list.some((m) => m.id === ai.model) ? ai.model : pickDefaultModel(list);
      updateSettings({ ai: { apiKey: k.trim(), model, enabled: true } });
      setStatus({ ok: true, text: `Clé valide · modèle ${model}` });
    } catch (e: any) {
      setStatus({ ok: false, text: e?.message || 'Clé refusée' });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (ai.apiKey) listModels(ai.apiKey).then(setModels).catch(() => {});
  }, []);

  return (
    <div className="pt-1">
      <p className="text-sm text-ink-2">
        Les fonctions IA (assistant, bilan du mois, lecture de tickets, saisie libre avancée) utilisent <strong>Google Gemini</strong> avec votre propre clé. Elle est gratuite pour un usage personnel et reste uniquement sur ce téléphone.
      </p>
      <Button variant="soft" full className="mt-3" icon={<ExternalLink className="h-4 w-4" />} onClick={() => openExternal('https://aistudio.google.com/apikey')}>
        Obtenir une clé gratuite (Google AI Studio)
      </Button>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-[13px] text-muted">
        <li>Connectez-vous avec votre compte Google.</li>
        <li>Touchez « Create API key », puis copiez la clé (commence par AIza…).</li>
        <li>Collez-la ci-dessous et touchez « Vérifier ».</li>
      </ol>

      <Label>Clé API Gemini</Label>
      <div className="flex gap-2">
        <div className="flex flex-1 items-center rounded-[14px] bg-surface-2 pr-2">
          <KeyRound className="ml-3 h-4 w-4 shrink-0 text-muted" />
          <input
            type={show ? 'text' : 'password'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="AIza…"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent px-3 py-3 font-mono text-sm outline-none"
          />
          <button type="button" aria-label={show ? 'Masquer' : 'Afficher'} onClick={() => setShow(!show)} className="text-muted">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <Button variant="primary" loading={busy} disabled={!key.trim()} onClick={() => test()}>
          Vérifier
        </Button>
      </div>
      {status && <p className={`mt-2 rounded-xl p-3 text-sm ${status.ok ? 'bg-accent-soft text-accent' : 'bg-bad-soft text-bad'}`}>{status.text}</p>}

      {ai.apiKey && (
        <>
          <Toggle checked={ai.enabled} onChange={(v) => updateSettings({ ai: { enabled: v } })} label="Activer l’IA" hint="Désactivée : l’assistant répond avec le moteur local hors-ligne." />
          <Label hint="automatique conseillé">Modèle</Label>
          <Select value={ai.model} onChange={(v) => updateSettings({ ai: { model: v } })}>
            <option value="">Automatique (gemini-flash-latest)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.id}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            className="mt-3"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={() => {
              setKey('');
              setStatus(null);
              updateSettings({ ai: { apiKey: '', model: '' } });
            }}
          >
            Retirer la clé
          </Button>
        </>
      )}
      <p className="mt-4 text-[12px] text-muted">
        Confidentialité : seuls des chiffres résumés (enveloppes, totaux, dernières opérations) sont envoyés à Gemini au moment où vous utilisez une fonction IA. La clé n’est jamais incluse dans les sauvegardes.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

export function DriveRestorePanel() {
  const [list, setList] = useState<DriveBackup[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    try {
      if (!store.get().settings.drive.connected) await connectDrive();
      setList(await driveList());
    } catch (e: any) {
      toast(e?.message || 'Google Drive indisponible', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (!list)
    return (
      <Button full loading={busy} onClick={load}>
        Se connecter et voir mes sauvegardes
      </Button>
    );
  if (!list.length) return <p className="text-sm text-muted">Aucune sauvegarde dans le dossier « SmartBudget Backups ».</p>;
  return (
    <div className="divide-y divide-line">
      {list.slice(0, 8).map((b) => (
        <div key={b.id} className="flex items-center gap-2 py-2">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">{new Date(b.createdTime).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</div>
            <div className="text-[12px] text-muted">
              {b.transactions ?? '?'} opérations · {formatBytes(b.size)}
            </div>
          </div>
          <Button
            variant="soft"
            onClick={async () => {
              try {
                await driveRestore(b.id);
                toast('Sauvegarde restaurée');
              } catch (e: any) {
                toast(e?.message || 'Restauration impossible', { tone: 'error' });
              }
            }}
          >
            Restaurer
          </Button>
        </div>
      ))}
    </div>
  );
}

function BackupPage() {
  const d = useData();
  const drv = d.settings.drive;
  const [busy, setBusy] = useState<string>('');
  const [remote, setRemote] = useState<DriveBackup[] | null>(null);
  const [snaps, setSnaps] = useState<Snapshot[]>([]);

  const refreshSnaps = () => listSnapshots().then(setSnaps);
  useEffect(() => {
    refreshSnaps();
    if (drv.connected) driveList(false).then(setRemote).catch(() => {});
  }, []);

  const [connectError, setConnectError] = useState('');

  const run = async (id: string, fn: () => Promise<unknown>, ok?: string, onError?: (msg: string) => void) => {
    setBusy(id);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e: any) {
      const msg = e?.message || 'Opération impossible';
      if (onError) onError(msg);
      else toast(msg, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="pt-1">
      <section className="card p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface-2">
            <svg viewBox="0 0 87.3 78" className="h-5 w-5" aria-hidden="true">
              <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
              <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
              <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
              <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
              <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
              <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Google Drive</div>
            <div className="truncate text-[13px] text-muted">
              {drv.connected ? `${drv.email || 'Connecté'} · ${drv.lastBackupAt ? `dernière ${relativeTime(drv.lastBackupAt)}` : 'jamais sauvegardé'}` : 'Dossier « SmartBudget Backups » sur votre Drive'}
            </div>
          </div>
        </div>
        {!drv.connected ? (
          <>
            {!isNative && (
              <>
                <Label hint="version navigateur uniquement">Client ID Web Google</Label>
                <TextInput value={drv.webClientId || ''} onChange={(e) => updateSettings({ drive: { webClientId: e.target.value.trim() } })} placeholder="xxxx.apps.googleusercontent.com" />
              </>
            )}
            {connectError && <p className="mt-3 rounded-xl bg-bad-soft p-3 text-[13px] leading-snug text-bad">{connectError}</p>}
            <Button
              variant="primary"
              full
              className="mt-3"
              loading={busy === 'connect'}
              onClick={() => {
                setConnectError('');
                run('connect', connectDrive, 'Google Drive connecté', setConnectError);
              }}
            >
              Connecter Google Drive
            </Button>
          </>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button
                variant="primary"
                loading={busy === 'up'}
                icon={<Upload className="h-4 w-4" />}
                onClick={() =>
                  run(
                    'up',
                    async () => {
                      await driveBackupNow();
                      setRemote(await driveList());
                    },
                    'Sauvegardé sur Google Drive',
                  )
                }
              >
                Sauvegarder
              </Button>
              <Button loading={busy === 'list'} icon={<RefreshCw className="h-4 w-4" />} onClick={() => run('list', async () => setRemote(await driveList()))}>
                Actualiser
              </Button>
            </div>
            <Toggle checked={drv.autoBackup} onChange={(v) => updateSettings({ drive: { autoBackup: v } })} label="Sauvegarde automatique quotidienne" hint="À l’ouverture de l’app, si des données ont changé" />
            <Label>Copies conservées sur Drive</Label>
            <Segmented value={String(drv.keep)} onChange={(v) => updateSettings({ drive: { keep: Number(v) } })} options={['10', '20', '50'].map((x) => ({ value: x, label: x }))} />
            {remote && (
              <>
                <Label>{remote.length} sauvegarde{remote.length > 1 ? 's' : ''} sur Drive</Label>
                <div className="divide-y divide-line rounded-2xl bg-surface-2 px-3">
                  {remote.slice(0, 15).map((b) => (
                    <div key={b.id} className="flex items-center gap-2 py-2.5">
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="font-medium">{new Date(b.createdTime).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</div>
                        <div className="text-[12px] text-muted">
                          {b.transactions ?? '?'} opérations · {formatBytes(b.size)}
                          {b.appVersion ? ` · v${b.appVersion}` : ''}
                          {b.device ? ` · ${b.device}` : ''}
                        </div>
                      </div>
                      <Button
                        variant="soft"
                        loading={busy === b.id}
                        onClick={async () => {
                          if (await confirmDialog({ title: 'Restaurer cette sauvegarde ?', body: 'Vos données actuelles seront remplacées. Une copie de sécurité locale est faite avant.', confirm: 'Restaurer' }))
                            run(b.id, () => driveRestore(b.id), 'Sauvegarde restaurée');
                        }}
                      >
                        <RotateCcw className="h-4 w-4" />
                      </Button>
                      <button
                        type="button"
                        aria-label="Supprimer"
                        className="p-2 text-muted"
                        onClick={async () => {
                          if (await confirmDialog({ title: 'Supprimer cette sauvegarde de Drive ?', confirm: 'Supprimer', danger: true }))
                            run(b.id, async () => {
                              await driveDelete(b.id);
                              setRemote((r) => (r || []).filter((x) => x.id !== b.id));
                            });
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <Button variant="ghost" className="mt-2" onClick={() => run('dc', disconnectDrive, 'Google Drive déconnecté')}>
              Déconnecter
            </Button>
          </>
        )}
      </section>

      <section className="card mt-4 p-4">
        <div className="font-semibold">Fichier de sauvegarde</div>
        <p className="mt-1 text-[13px] text-muted">Enregistrez un fichier .json où vous voulez (Téléchargements, WhatsApp, e-mail…) et restaurez-le sur n’importe quel appareil.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button icon={<Download className="h-4 w-4" />} onClick={() => run('exp', exportBackupFile)}>
            Exporter
          </Button>
          <Button
            icon={<Upload className="h-4 w-4" />}
            onClick={() =>
              run('imp', async () => {
                const data = await importBackupFile();
                if (!data) return;
                if (await confirmDialog({ title: 'Restaurer ce fichier ?', body: `${data.transactions.length} opérations. Vos données actuelles seront remplacées (copie de sécurité faite avant).`, confirm: 'Restaurer' })) {
                  await restoreData(data, 'Avant import de fichier');
                  toast('Fichier restauré');
                }
              })
            }
          >
            Importer
          </Button>
        </div>
      </section>

      <section className="card mt-4 p-4">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Copies sur le téléphone</div>
          <button
            type="button"
            className="text-sm font-semibold text-accent"
            onClick={async () => {
              await addSnapshot(store.get(), 'Copie manuelle', 'manual');
              refreshSnaps();
              toast('Copie créée');
            }}
          >
            + Créer
          </button>
        </div>
        <p className="mt-1 text-[13px] text-muted">Une copie par jour, et avant chaque restauration ou mise à jour.</p>
        <div className="mt-2 divide-y divide-line">
          {snaps.map((s) => (
            <div key={s.id} className="flex items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate font-medium">{s.label}</div>
                <div className="text-[12px] text-muted">
                  {new Date(s.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {s.stats.transactions} opérations
                </div>
              </div>
              <button
                type="button"
                className="rounded-full bg-accent-soft px-3 py-1.5 text-[13px] font-semibold text-accent"
                onClick={async () => {
                  if (await confirmDialog({ title: 'Revenir à cette copie ?', body: 'Les données actuelles seront remplacées (copie de sécurité faite avant).', confirm: 'Restaurer' })) {
                    await restoreData(s.data, 'Avant retour à une copie');
                    refreshSnaps();
                    toast('Copie restaurée');
                  }
                }}
              >
                Restaurer
              </button>
              <button
                type="button"
                aria-label="Supprimer"
                className="p-2 text-muted"
                onClick={async () => {
                  await deleteSnapshot(s.id);
                  refreshSnaps();
                }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          {!snaps.length && <p className="py-3 text-sm text-muted">Aucune copie pour l’instant.</p>}
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

function UpdatesPage() {
  const d = useData();
  const u = d.settings.updates;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const check = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await checkForUpdate(u.repo);
      updateSettings({ updates: { lastCheckAt: new Date().toISOString() } });
      if (r.available && r.latest) {
        updateState.release = r.latest;
        openSheet({ kind: 'update' });
      } else setMsg(r.latest ? `Vous avez la dernière version (${r.current}).` : 'Aucune version publiée pour l’instant.');
    } catch (e: any) {
      setMsg(e?.message || 'Vérification impossible');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pt-1">
      <div className="card flex items-center gap-4 p-4">
        <LogoMark size={52} />
        <div>
          <div className="title text-lg">SmartBudget {__APP_VERSION__}</div>
          <div className="text-[13px] text-muted">{u.lastCheckAt ? `Vérifié ${relativeTime(u.lastCheckAt)}` : 'Jamais vérifié'}</div>
        </div>
      </div>
      <Button variant="primary" full className="mt-4" loading={busy} onClick={check} icon={<RefreshCw className="h-4 w-4" />}>
        Rechercher une mise à jour
      </Button>
      {msg && <p className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">{msg}</p>}
      <Toggle checked={u.autoCheck} onChange={(v) => updateSettings({ updates: { autoCheck: v } })} label="Vérifier au démarrage" hint="Propose d’installer dès qu’une nouvelle version est publiée" />
      <Label hint="GitHub">Source des mises à jour</Label>
      <TextInput value={u.repo} onChange={(e) => updateSettings({ updates: { repo: e.target.value } })} />
      {u.skippedVersion && (
        <button type="button" className="mt-3 text-sm font-semibold text-accent" onClick={() => updateSettings({ updates: { skippedVersion: undefined } })}>
          Ne plus ignorer la version {u.skippedVersion}
        </button>
      )}
      <p className="mt-4 text-[12px] text-muted">Les mises à jour sont téléchargées depuis les « Releases » GitHub du dépôt, puis installées par Android. Vos données ne sont jamais effacées.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Appearance, reminders, data, about
// ---------------------------------------------------------------------------

function AppearancePage() {
  const d = useData();
  const s = d.settings;
  return (
    <div className="pt-1">
      <Label>Thème</Label>
      <Segmented<ThemeMode>
        value={s.theme}
        onChange={(v) => updateSettings({ theme: v })}
        options={[
          { value: 'system', label: 'Auto' },
          { value: 'light', label: 'Clair' },
          { value: 'dark', label: 'Sombre' },
        ]}
      />
      <Label>Devise</Label>
      <Select value={s.currency} onChange={(v) => updateSettings({ currency: v })}>
        {CURRENCIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} — {c.label}
          </option>
        ))}
      </Select>
      <p className="mt-2 text-[12px] text-muted">Changer de devise ne convertit pas les montants existants.</p>
      <Toggle checked={s.hideAmounts} onChange={(v) => updateSettings({ hideAmounts: v })} label="Masquer les montants" />
    </div>
  );
}

function RemindersPage() {
  const d = useData();
  const r = d.settings.reminders;
  const set = async (patch: Partial<typeof r>) => {
    if ((patch.daily || patch.bills) && isNative) {
      const ok = await ensurePermission();
      if (!ok) {
        toast('Autorisez les notifications dans les réglages Android', { tone: 'error' });
        return;
      }
    }
    updateSettings({ reminders: patch });
    setTimeout(() => syncReminders(store.get()), 50);
  };
  return (
    <div className="pt-1">
      {!isNative && <p className="mb-2 rounded-xl bg-info-soft p-3 text-sm">Les rappels fonctionnent dans l’application Android.</p>}
      <Toggle checked={r.daily} onChange={(v) => set({ daily: v })} label="Rappel quotidien" hint="Un petit message pour noter les dépenses du jour" />
      {r.daily && (
        <>
          <Label>Heure</Label>
          <input type="time" value={r.time} onChange={(e) => set({ time: e.target.value || '20:30' })} className="field" />
        </>
      )}
      <Toggle checked={r.bills} onChange={(v) => set({ bills: v })} label="Rappel des échéances" hint="La veille de chaque facture, à 9 h" />
    </div>
  );
}

function DataPage() {
  const d = useData();
  return (
    <div className="pt-1">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ['Opérations', d.transactions.length],
          ['Mois', Object.keys(d.months).length],
          ['Enveloppes', d.envelopes.filter((e) => !e.archived).length],
        ].map(([l, v]) => (
          <div key={l as string} className="rounded-2xl bg-surface-2 py-3">
            <div className="title text-xl">{v}</div>
            <div className="text-[12px] text-muted">{l}</div>
          </div>
        ))}
      </div>
      <Button full className="mt-4" icon={<Download className="h-4 w-4" />} onClick={() => exportCsv()}>
        Exporter toutes les opérations (CSV / Excel)
      </Button>

      <Label>Journal d’activité</Label>
      <div className="max-h-72 divide-y divide-line overflow-y-auto rounded-2xl bg-surface-2 px-3">
        {d.activity.slice(0, 100).map((a) => (
          <div key={a.id} className="py-2 text-sm">
            <div>{a.text}</div>
            <div className="text-[12px] text-muted">{relativeTime(a.at)}</div>
          </div>
        ))}
        {!d.activity.length && <p className="py-3 text-sm text-muted">Rien pour l’instant.</p>}
      </div>

      <Button
        variant="danger"
        full
        className="mt-6"
        icon={<Trash2 className="h-4 w-4" />}
        onClick={async () => {
          if (!(await confirmDialog({ title: 'Tout effacer ?', body: 'Toutes les opérations, enveloppes et objectifs seront supprimés de ce téléphone. Une copie de sécurité locale est faite avant.', confirm: 'Tout effacer', danger: true })))
            return;
          await addSnapshot(store.get(), 'Avant effacement complet', 'safety');
          const keep = store.get().settings;
          const fresh = emptyData();
          fresh.settings = { ...fresh.settings, ai: keep.ai, drive: keep.drive, updates: keep.updates, theme: keep.theme };
          eraseAllData(fresh);
          uiStore.set({ sheets: [] });
          toast('Données effacées');
        }}
      >
        Effacer toutes les données
      </Button>
    </div>
  );
}

function AboutPage() {
  return (
    <div className="flex flex-col items-center pt-6 text-center">
      <LogoMark size={80} />
      <div className="title mt-4 text-2xl">SmartBudget</div>
      <div className="text-sm text-muted">
        Version {__APP_VERSION__} · {new Date(__BUILD_DATE__).toLocaleDateString('fr-FR')}
      </div>
      <p className="mt-4 max-w-sm text-sm text-ink-2">Budget par enveloppes, assistant IA Gemini, sauvegarde Google Drive. Vos données restent sur votre téléphone.</p>
      <p className="mt-6 text-[12px] text-muted">Police Public Sans — SIL Open Font License.</p>
      <Button variant="ghost" className="mt-4" onClick={closeSheet}>
        Fermer
      </Button>
    </div>
  );
}

export { Spinner };
