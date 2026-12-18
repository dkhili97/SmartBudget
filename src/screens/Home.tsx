import { ArrowRight, Camera, CalendarClock, Check, SendHorizontal, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { accountBalances, computeMonth, goalProgress, netWorth } from '../core/engine';
import { dayLabel, shortDate } from '../core/format';
import { localInsights, type Insight } from '../core/insights';
import { today } from '../core/util';
import { parseEntries } from '../services/ai';
import { payBill } from '../state/actions';
import { openSheet, setTab, toast, useData, useUi } from '../state/store';
import { Bar, Button, Money, SectionTitle, useFmt } from '../ui/kit';
import { TxRow } from './Activity';

export function HomeScreen() {
  const d = useData();
  const { month } = useUi();
  const f = useFmt();
  const m = computeMonth(d, month);
  const insights = useMemo(() => localInsights(d, month, (n) => f(n)).slice(0, 3), [d, month]);
  const bal = accountBalances(d);
  const nw = netWorth(d, bal);
  const recent = useMemo(
    () => [...d.transactions].filter((t) => t.date.startsWith(month)).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).slice(0, 5),
    [d.transactions, month],
  );
  const upcoming = m.bills.filter((b) => b.status !== 'paid').slice(0, 3);
  const goals = d.goals.filter((g) => !g.archived).slice(0, 3);
  const name = d.settings.userName;

  const consumptionBudget = m.envelopes.filter((r) => r.env.group !== 'savings').reduce((s, r) => s + r.budget, 0);

  return (
    <div className="space-y-3 pt-1">
      {/* Spotlight: the one number that matters today */}
      <section className="card anim-rise overflow-hidden p-5">
        {m.phase === 'current' ? (
          <>
            <div className="text-sm font-medium text-muted">{name ? `${name}, à` : 'À'} dépenser aujourd’hui</div>
            <div className="title num mt-1 text-[44px] leading-none">
              <Money value={m.safeToday ?? 0} compact />
            </div>
            <p className="mt-2 text-sm text-ink-2">
              <Money value={m.flexibleLeft} className="font-semibold" /> de marge sur {m.daysLeft} jour{m.daysLeft > 1 ? 's' : ''}
              {m.unpaidBills > 0 && (
                <>
                  {' '}
                  · <Money value={m.unpaidBills} /> d’échéances réservées
                </>
              )}
            </p>
          </>
        ) : (
          <>
            <div className="text-sm font-medium text-muted">{m.phase === 'past' ? 'Bilan du mois' : 'Mois à venir'}</div>
            <div className="title num mt-1 text-[40px] leading-none">
              <Money value={m.phase === 'past' ? m.remaining : m.base} tone="auto" />
            </div>
            <p className="mt-2 text-sm text-ink-2">{m.phase === 'past' ? 'restant après dépenses et épargne' : 'de revenu prévu'}</p>
          </>
        )}

        {m.base > 0 && (
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-[13px] text-muted">
              <span>
                Dépensé <Money value={m.consumption} className="font-semibold text-ink" /> / <Money value={consumptionBudget} />
              </span>
              {m.pace !== null && m.phase === 'current' && (
                <span className={m.pace > 1.1 ? 'font-semibold text-warn' : ''}>{m.pace > 1.1 ? 'Rythme rapide' : m.pace < 0.9 ? 'En avance' : 'Dans le rythme'}</span>
              )}
            </div>
            <Bar value={consumptionBudget > 0 ? m.consumption / consumptionBudget : 0} marker={m.phase === 'current' ? m.dayIndex / m.dim : undefined} over={m.consumption > consumptionBudget} height={10} />
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Revenu" value={m.base} />
              <Stat label="Épargné" value={m.saved} />
              <Stat label="Fin de mois" value={m.phase === 'current' ? m.projectedLeftover : m.remaining} hint={m.phase === 'current' ? 'projection' : undefined} />
            </div>
          </div>
        )}
        {m.base <= 0 && (
          <Button variant="primary" full className="mt-4" onClick={() => openSheet({ kind: 'plan' })}>
            Définir mon revenu du mois
          </Button>
        )}
      </section>

      <QuickEntry />

      {insights.length > 0 && (
        <section className="space-y-2">
          {insights.map((i) => (
            <InsightCard key={i.id} insight={i} />
          ))}
        </section>
      )}

      {upcoming.length > 0 && (
        <>
          <SectionTitle action={<LinkBtn onClick={() => setTab('budget')}>Toutes</LinkBtn>}>Échéances</SectionTitle>
          <div className="card divide-y divide-line">
            {upcoming.map((b) => (
              <div key={b.rec.id} className="flex items-center gap-3 px-4 py-3">
                <div className={`grid h-10 w-10 place-items-center rounded-xl ${b.status === 'overdue' ? 'bg-bad-soft text-bad' : 'bg-surface-2 text-ink-2'}`}>
                  <CalendarClock className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{b.rec.name}</div>
                  <div className={`text-[13px] ${b.status === 'overdue' ? 'font-semibold text-bad' : 'text-muted'}`}>
                    {b.status === 'overdue' ? 'En retard · ' : ''}
                    {dayLabel(b.dueDate, today())}
                  </div>
                </div>
                <Money value={b.rec.amount} className="font-semibold" />
                <button type="button" aria-label={`Marquer ${b.rec.name} payée`} onClick={() => payBill(b.rec.id, month)} className="pressable grid h-9 w-9 place-items-center rounded-full bg-accent-soft text-accent">
                  <Check className="h-4 w-4" strokeWidth={3} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-3 pt-3">
        <button type="button" onClick={() => setTab('goals')} className="card pressable p-4 text-left">
          <div className="text-[13px] text-muted">Total des comptes</div>
          <Money value={nw} className="title mt-1 block text-xl" tone="auto" />
          <div className="mt-1 text-[13px] text-muted">{d.accounts.filter((a) => !a.archived).length} comptes</div>
        </button>
        <button type="button" onClick={() => setTab('goals')} className="card pressable p-4 text-left">
          <div className="text-[13px] text-muted">Objectifs</div>
          {goals.length ? (
            <div className="mt-2 space-y-2">
              {goals.slice(0, 2).map((g) => {
                const p = goalProgress(d, g);
                return (
                  <div key={g.id}>
                    <div className="mb-1 truncate text-[13px] font-medium">
                      {g.icon} {g.name}
                    </div>
                    <Bar value={p.pct} color="var(--savings)" height={6} />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-1 text-sm font-medium text-accent">Créer un objectif</div>
          )}
        </button>
      </div>

      <SectionTitle action={recent.length ? <LinkBtn onClick={() => setTab('activity')}>Tout voir</LinkBtn> : undefined}>Dernières opérations</SectionTitle>
      {recent.length ? (
        <div className="card divide-y divide-line overflow-hidden">
          {recent.map((t) => (
            <TxRow key={t.id} tx={t} showDate />
          ))}
        </div>
      ) : (
        <div className="card p-5 text-center text-sm text-muted">Aucune opération ce mois-ci. Touchez + ou écrivez « café 2,5 » ci-dessus.</div>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-2 py-2.5">
      <div className="text-[12px] text-muted">{label}</div>
      <Money value={value} compact className="block text-[15px] font-semibold" tone="auto" />
      {hint && <div className="text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

function LinkBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1 text-sm font-semibold text-accent">
      {children}
      <ArrowRight className="h-4 w-4" />
    </button>
  );
}

export function InsightCard({ insight: i }: { insight: Insight }) {
  const { month } = useUi();
  const tone = {
    good: 'bg-accent-soft text-accent',
    info: 'bg-info-soft text-needs',
    warn: 'bg-warn-soft text-warn',
    bad: 'bg-bad-soft text-bad',
  }[i.tone];
  const run = () => {
    const a = i.action;
    if (!a) return;
    if (a.kind === 'open-envelope' && a.ref) openSheet({ kind: 'envelope-detail', envelopeId: a.ref });
    else if (a.kind === 'open-budget') setTab('budget');
    else if (a.kind === 'open-goal' && a.ref) openSheet({ kind: 'goal', goalId: a.ref });
    else if (a.kind === 'pay-bill' && a.ref) payBill(a.ref, month);
    else if (a.kind === 'add-recurring')
      openSheet({ kind: 'recurring', preset: { name: a.payload.desc, amount: a.payload.amount, dayOfMonth: a.payload.day, envelopeId: a.payload.envelopeId } });
  };
  return (
    <div className="card anim-rise flex items-start gap-3 p-4">
      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(--${i.tone === 'info' ? 'needs' : i.tone})` }} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-snug">{i.title}</div>
        <div className="mt-0.5 text-sm text-ink-2">{i.body}</div>
      </div>
      {i.action && (
        <button type="button" onClick={run} className={`pressable shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold ${tone}`}>
          {i.action.label}
        </button>
      )}
    </div>
  );
}

/** Type "café 3,5 et taxi 8 hier" — parsed locally, AI only as a fallback. */
function QuickEntry() {
  const d = useData();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const { entries } = await parseEntries(d, text);
      if (!entries.length) {
        toast('Aucun montant trouvé. Exemple : « courses 45,300 »', { tone: 'error' });
        return;
      }
      quickDraft.entries = entries;
      openSheet({ kind: 'quick' });
      setText('');
    } catch (e: any) {
      toast(e?.message || 'Analyse impossible', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card flex items-center gap-1 p-1.5 pl-4">
      <Sparkles className="h-4 w-4 shrink-0 text-accent" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder="café 2,5 et taxi 8 hier…"
        enterKeyHint="send"
        className="min-w-0 flex-1 bg-transparent px-2 py-2.5 outline-none placeholder:text-muted"
        aria-label="Saisie rapide en langage naturel"
      />
      {text ? (
        <button type="button" aria-label="Analyser" onClick={submit} disabled={busy} className="pressable grid h-10 w-10 place-items-center rounded-xl bg-accent text-on-accent">
          {busy ? <span className="anim-spin h-4 w-4 rounded-full border-2 border-on-accent border-t-transparent" /> : <SendHorizontal className="h-4 w-4" />}
        </button>
      ) : (
        <button type="button" aria-label="Scanner un ticket" onClick={() => openSheet({ kind: 'receipt' })} className="pressable grid h-10 w-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2">
          <Camera className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}

/** Shared draft between the quick entry bar and its confirmation sheet. */
export const quickDraft: { entries: import('../core/categorize').ParsedEntry[] } = { entries: [] };

export { shortDate };
