import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { BarChart3, ChevronLeft, ChevronRight, Home, ListOrdered, PiggyBank, Plus, Settings2, Sparkles, Wallet } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { monthLabel } from './core/format';
import { addMonths, compareVersions, currentMonth } from './core/util';
import { Activity } from './screens/Activity';
import { Budget } from './screens/Budget';
import { Goals } from './screens/Goals';
import { HomeScreen } from './screens/Home';
import { Insights } from './screens/Insights';
import { Onboarding } from './screens/Onboarding';
import { autoDriveBackupIfDue } from './services/backup';
import { isNative } from './services/native';
import { syncReminders } from './services/notifications';
import { addSnapshot, dailySnapshot } from './services/storage';
import { checkForUpdate, updateState } from './services/updater';
import { SheetHost } from './sheets/SheetHost';
import { updateSettings } from './state/actions';
import { bootInfo, closeSheet, openSheet, setMonth, setTab, store, uiStore, useData, useUi, type Tab } from './state/store';
import { ConfirmHost, IconButton } from './ui/kit';

function applyTheme(theme: string) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  if (isNative) {
    StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
  }
}

const TABS: Array<{ id: Tab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Accueil', icon: Home },
  { id: 'activity', label: 'Opérations', icon: ListOrdered },
  { id: 'budget', label: 'Budget', icon: Wallet },
  { id: 'goals', label: 'Épargne', icon: PiggyBank },
  { id: 'insights', label: 'Analyses', icon: BarChart3 },
];

export default function App() {
  const data = useData();
  const ui = useUi();
  const booted = useRef(false);

  // Theme
  useEffect(() => {
    applyTheme(data.settings.theme);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const fn = () => applyTheme(store.get().settings.theme);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [data.settings.theme]);

  // One-time boot tasks: migration safety copy, daily snapshot, Drive auto-backup, update check, reminders.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      if (bootInfo.migratedFromV1) {
        await addSnapshot(store.get(), 'Migration depuis la v1 (données converties)', 'safety');
      }
      await dailySnapshot(store.get());
      syncReminders(store.get());
      autoDriveBackupIfDue();
      const s = store.get().settings.updates;
      const sixHours = 6 * 3600 * 1000;
      if (s.autoCheck && (!s.lastCheckAt || Date.now() - new Date(s.lastCheckAt).getTime() > sixHours || isNative)) {
        try {
          const r = await checkForUpdate(s.repo);
          updateSettings({ updates: { lastCheckAt: new Date().toISOString() } });
          if (r.available && r.latest && compareVersions(r.latest.version, s.skippedVersion || '0') !== 0) {
            updateState.release = r.latest;
            openSheet({ kind: 'update' });
          }
        } catch {
          /* offline: try next launch */
        }
      }
    })();
  }, []);

  // Android back button closes sheets, then goes home, then exits.
  useEffect(() => {
    if (!isNative) return;
    const h = CapApp.addListener('backButton', () => {
      const u = uiStore.get();
      if (u.sheets.length) closeSheet();
      else if (u.tab !== 'home') setTab('home');
      else CapApp.exitApp();
    });
    const r = CapApp.addListener('resume', () => {
      if (uiStore.get().month < currentMonth() && uiStore.get().month === addMonths(currentMonth(), -1)) setMonth(currentMonth());
      autoDriveBackupIfDue();
    });
    return () => {
      h.then((x) => x.remove());
      r.then((x) => x.remove());
    };
  }, []);

  // Re-schedule reminders when bills or reminder settings change.
  const remindKey = JSON.stringify([data.settings.reminders, data.recurring.map((r) => [r.id, r.amount, r.dayOfMonth, r.active, r.remind])]);
  useEffect(() => {
    syncReminders(store.get());
  }, [remindKey]);

  if (!data.settings.onboarded) return <Onboarding />;

  const isCurrent = ui.month === currentMonth();
  const showMonth = ui.tab !== 'goals';

  return (
    <div className="mx-auto flex h-full max-w-xl flex-col">
      <header className="z-20 flex items-center gap-1 bg-bg/95 px-3 pb-2 backdrop-blur" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        {showMonth ? (
          <div className="flex min-w-0 flex-1 items-center">
            <IconButton label="Mois précédent" onClick={() => setMonth(addMonths(ui.month, -1))}>
              <ChevronLeft className="h-5 w-5" />
            </IconButton>
            <button type="button" onClick={() => openSheet({ kind: 'months' })} className="pressable min-w-0 rounded-xl px-1 text-left">
              <div className="title truncate text-[19px]">{monthLabel(ui.month)}</div>
              {!isCurrent && <div className="-mt-0.5 text-xs font-medium text-accent">Revenir au mois en cours</div>}
            </button>
            <IconButton label="Mois suivant" onClick={() => setMonth(addMonths(ui.month, 1))}>
              <ChevronRight className="h-5 w-5" />
            </IconButton>
          </div>
        ) : (
          <div className="title flex-1 px-2 text-[19px]">Comptes & objectifs</div>
        )}
        <IconButton label="Assistant IA" onClick={() => openSheet({ kind: 'assistant' })}>
          <Sparkles className="h-5 w-5 text-accent" />
        </IconButton>
        <IconButton label="Réglages" onClick={() => openSheet({ kind: 'settings' })}>
          <Settings2 className="h-5 w-5" />
        </IconButton>
      </header>

      <main key={ui.tab} className="scroll-area anim-fade flex-1 px-4 pb-28">
        {ui.tab === 'home' && <HomeScreen />}
        {ui.tab === 'activity' && <Activity />}
        {ui.tab === 'budget' && <Budget />}
        {ui.tab === 'goals' && <Goals />}
        {ui.tab === 'insights' && <Insights />}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl border-t border-line bg-surface/95 backdrop-blur"
        style={{ paddingBottom: 'var(--safe-bottom)' }}
        aria-label="Navigation principale"
      >
        <div className="relative grid grid-cols-5">
          {TABS.map((t) => {
            const active = ui.tab === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${active ? 'text-accent' : 'text-muted'}`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <button
        type="button"
        aria-label="Ajouter une opération"
        onClick={() => openSheet({ kind: 'tx' })}
        className="pressable fixed z-40 grid h-14 w-14 place-items-center rounded-2xl bg-accent text-on-accent shadow-[var(--shadow)]"
        style={{ right: 'max(16px, calc(50% - 36rem / 2 + 16px))', bottom: 'calc(var(--safe-bottom) + 76px)' }}
      >
        <Plus className="h-7 w-7" strokeWidth={2.5} />
      </button>

      <SheetHost />
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}

function ToastHost() {
  const ui = useUi();
  if (!ui.toasts.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[80] mx-auto flex max-w-xl flex-col items-center gap-2 px-4" style={{ bottom: 'calc(var(--safe-bottom) + 142px)' }}>
      {ui.toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`anim-rise pointer-events-auto flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-[var(--shadow)] ${t.tone === 'error' ? 'bg-bad text-white' : 'bg-ink text-bg'}`}
        >
          <span className="flex-1">{t.text}</span>
          {t.action && (
            <button
              type="button"
              className="font-bold text-accent-soft underline-offset-2 hover:underline"
              onClick={() => {
                t.action!.run();
                uiStore.set({ toasts: uiStore.get().toasts.filter((x) => x.id !== t.id) });
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
