import { CalendarClock, Check, ChevronRight, Plus, RotateCcw, Wand2 } from 'lucide-react';
import { GROUP_ORDER, GROUPS, STRATEGIES } from '../core/defaults';
import { computeMonth, type EnvelopeRow } from '../core/engine';
import { dayLabel } from '../core/format';
import { today } from '../core/util';
import { autoFillAllocations, payBill, resetPlanToInherited } from '../state/actions';
import { openSheet, useData, useUi } from '../state/store';
import { Bar, Button, confirmDialog, Money, SectionTitle } from '../ui/kit';

export function Budget() {
  const d = useData();
  const { month } = useUi();
  const m = computeMonth(d, month);
  const strat = m.plan.strategy === 'custom' ? 'Personnalisée' : STRATEGIES[m.plan.strategy]?.label;

  return (
    <div className="pt-1">
      {/* Spotlight: money left to assign */}
      <section className="card p-5">
        <button type="button" onClick={() => openSheet({ kind: 'plan' })} className="flex w-full flex-wrap items-start justify-between gap-2 text-left">
          <div className="min-w-0">
            <div className="text-sm font-medium text-muted">Revenu du mois</div>
            <Money value={m.base} className="title mt-0.5 block text-3xl" />
            {m.receivedIncome > m.plannedIncome && m.plannedIncome > 0 && (
              <div className="text-[13px] text-good">
                dont <Money value={m.receivedIncome - m.plannedIncome} /> de revenus en plus
              </div>
            )}
          </div>
          <span className="flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-ink-2">
            {strat} {m.plan.ratios.needs}/{m.plan.ratios.wants}/{m.plan.ratios.savings}
            <ChevronRight className="h-4 w-4" />
          </span>
        </button>

        <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-2">
          {m.groups.map((g) => (
            <div key={g.group} style={{ width: `${m.base > 0 ? Math.min(100, (g.allocated / m.base) * 100) : 0}%`, background: GROUPS[g.group].color }} />
          ))}
        </div>

        <div
          className={`mt-4 flex items-center justify-between rounded-2xl px-4 py-3 ${
            Math.abs(m.toAllocate) < 0.5 ? 'bg-accent-soft' : m.toAllocate > 0 ? 'bg-info-soft' : 'bg-bad-soft'
          }`}
        >
          <div>
            <div className="text-[13px] font-semibold">{Math.abs(m.toAllocate) < 0.5 ? 'Chaque dinar a un rôle' : m.toAllocate > 0 ? 'À répartir' : 'Trop alloué'}</div>
            <div className="text-[12px] text-ink-2">{Math.abs(m.toAllocate) < 0.5 ? 'Budget équilibré.' : m.toAllocate > 0 ? 'Placez-le dans une enveloppe.' : 'Réduisez une enveloppe.'}</div>
          </div>
          {Math.abs(m.toAllocate) >= 0.5 && <Money value={m.toAllocate} className={`title text-xl ${m.toAllocate < 0 ? 'text-bad' : ''}`} />}
          {Math.abs(m.toAllocate) < 0.5 && <Check className="h-6 w-6 text-accent" />}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="soft"
            icon={<Wand2 className="h-4 w-4" />}
            onClick={async () => {
              if (await confirmDialog({ title: 'Répartition automatique ?', body: `Les enveloppes de ${month} seront recalculées selon la stratégie ${m.plan.ratios.needs}/${m.plan.ratios.wants}/${m.plan.ratios.savings}.`, confirm: 'Répartir' }))
                autoFillAllocations(month);
            }}
          >
            Répartir auto
          </Button>
          {!m.plan.inherited && Object.keys(d.months).length > 1 && (
            <Button
              variant="ghost"
              icon={<RotateCcw className="h-4 w-4" />}
              onClick={async () => {
                if (await confirmDialog({ title: 'Reprendre le budget du mois précédent ?', body: 'Les montants spécifiques à ce mois seront remplacés.', confirm: 'Reprendre' })) resetPlanToInherited(month);
              }}
            >
              Comme le mois d’avant
            </Button>
          )}
        </div>
        {m.plan.inherited && m.plan.from && <p className="mt-2 text-[12px] text-muted">Budget repris automatiquement de {m.plan.from}. Toute modification le rend propre à ce mois.</p>}
      </section>

      {GROUP_ORDER.map((g) => {
        const gr = m.groups.find((x) => x.group === g)!;
        const rows = m.envelopes.filter((r) => r.env.group === g && !r.env.archived);
        return (
          <section key={g}>
            <SectionTitle
              action={
                <button type="button" onClick={() => openSheet({ kind: 'envelope', group: g })} className="flex items-center gap-1 text-sm font-semibold text-accent">
                  <Plus className="h-4 w-4" /> Enveloppe
                </button>
              }
            >
              <span className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: GROUPS[g].color }} />
                {GROUPS[g].label}
              </span>
              <span className={`block text-[13px] font-normal ${gr.allocated > gr.target + 0.5 ? 'text-warn' : 'text-muted'}`}>
                <Money value={gr.allocated} /> alloués · cible <Money value={gr.target} />
              </span>
            </SectionTitle>
            <div className="card divide-y divide-line overflow-hidden">
              {rows.length ? rows.map((r) => <EnvelopeLine key={r.env.id} row={r} showPace={m.phase === 'current' ? m.dayIndex / m.dim : undefined} />) : <div className="p-4 text-sm text-muted">Aucune enveloppe.</div>}
            </div>
          </section>
        );
      })}

      <SectionTitle
        action={
          <button type="button" onClick={() => openSheet({ kind: 'recurring' })} className="flex items-center gap-1 text-sm font-semibold text-accent">
            <Plus className="h-4 w-4" /> Échéance
          </button>
        }
      >
        Factures & revenus fixes
      </SectionTitle>
      <div className="card divide-y divide-line overflow-hidden">
        {m.bills.length ? (
          m.bills.map((b) => (
            <div key={b.rec.id} className="flex items-center gap-3 px-4 py-3">
              <button type="button" onClick={() => openSheet({ kind: 'recurring', recurringId: b.rec.id })} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${b.status === 'paid' ? 'bg-accent-soft text-accent' : b.status === 'overdue' ? 'bg-bad-soft text-bad' : 'bg-surface-2 text-ink-2'}`}>
                  {b.status === 'paid' ? <Check className="h-5 w-5" /> : <CalendarClock className="h-5 w-5" />}
                </div>
                <div className="min-w-0">
                  <div className="truncate font-medium">{b.rec.name}</div>
                  <div className="text-[13px] text-muted">
                    {b.status === 'paid' ? `${b.rec.type === 'income' ? 'Reçu' : 'Payé'} · ${dayLabel(b.paidTx!.date, today())}` : `Le ${Number(b.dueDate.slice(8))} · ${b.status === 'overdue' ? 'en retard' : 'à venir'}`}
                  </div>
                </div>
              </button>
              <Money value={b.rec.type === 'income' ? b.rec.amount : -b.rec.amount} sign={b.rec.type === 'income'} className="font-semibold" />
              {b.status !== 'paid' && (
                <button type="button" onClick={() => payBill(b.rec.id, month)} className="pressable rounded-full bg-accent-soft px-3 py-1.5 text-[13px] font-semibold text-accent">
                  {b.rec.type === 'income' ? 'Reçu' : 'Payé'}
                </button>
              )}
            </div>
          ))
        ) : (
          <div className="p-4 text-sm text-muted">Ajoutez loyer, internet, salaire… pour les prévoir et recevoir un rappel la veille.</div>
        )}
      </div>

      {d.envelopes.some((e) => e.archived) && (
        <details className="mt-6 px-1 text-sm text-muted">
          <summary className="cursor-pointer font-semibold">Enveloppes archivées</summary>
          <div className="card mt-2 divide-y divide-line">
            {d.envelopes
              .filter((e) => e.archived)
              .map((e) => (
                <button key={e.id} type="button" onClick={() => openSheet({ kind: 'envelope', envelopeId: e.id })} className="flex w-full items-center gap-3 px-4 py-3 text-left text-ink">
                  <span>{e.icon}</span>
                  <span className="flex-1">{e.name}</span>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </button>
              ))}
          </div>
        </details>
      )}
    </div>
  );
}

export function EnvelopeLine({ row: r, showPace }: { row: EnvelopeRow; showPace?: number }) {
  return (
    <button type="button" onClick={() => openSheet({ kind: 'envelope-detail', envelopeId: r.env.id })} className="block w-full px-4 py-3 text-left hover:bg-surface-2/60">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-lg">{r.env.icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate font-medium">{r.env.name}</span>
            <Money value={r.available} className={`shrink-0 font-semibold ${r.available < 0 ? 'text-bad' : r.status === 'warn' ? 'text-warn' : ''}`} />
          </div>
          <div className="mt-1.5">
            <Bar value={r.budget > 0 ? r.spent / r.budget : r.spent > 0 ? 1 : 0} color={`var(--${r.env.group})`} over={r.status === 'over'} marker={r.env.group !== 'savings' ? showPace : undefined} height={6} />
          </div>
          <div className="mt-1 flex justify-between text-[12px] text-muted">
            <span>
              {r.env.group === 'savings' ? 'Versé' : 'Dépensé'} <Money value={r.spent} /> / <Money value={r.budget} />
            </span>
            {r.carryIn !== 0 && (
              <span>
                report <Money value={r.carryIn} sign />
              </span>
            )}
          </div>
        </div>
      </div>
    </button>
  );
}
