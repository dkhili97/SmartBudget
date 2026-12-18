import { ArrowLeftRight, Plus, Target } from 'lucide-react';
import { ACCOUNT_KINDS } from '../core/defaults';
import { accountBalances, goalProgress, netWorth } from '../core/engine';
import { monthLabel } from '../core/format';
import { openSheet, useData } from '../state/store';
import { Bar, Button, Empty, Money, SectionTitle } from '../ui/kit';

export function Goals() {
  const d = useData();
  const bal = accountBalances(d);
  const nw = netWorth(d, bal);
  const accounts = d.accounts.filter((a) => !a.archived);
  const goals = d.goals.filter((g) => !g.archived);

  return (
    <div className="pt-1">
      <section className="card p-5">
        <div className="text-sm font-medium text-muted">Total disponible</div>
        <Money value={nw} className="title mt-0.5 block text-[38px] leading-tight" tone="auto" />
        <div className="mt-3 flex gap-2">
          <Button variant="soft" icon={<ArrowLeftRight className="h-4 w-4" />} onClick={() => openSheet({ kind: 'tx', mode: 'transfer' })}>
            Virement
          </Button>
          <Button variant="ghost" icon={<Plus className="h-4 w-4" />} onClick={() => openSheet({ kind: 'account' })}>
            Compte
          </Button>
        </div>
      </section>

      <SectionTitle>Comptes</SectionTitle>
      <div className="card divide-y divide-line overflow-hidden">
        {accounts.map((a) => (
          <button key={a.id} type="button" onClick={() => openSheet({ kind: 'account', accountId: a.id })} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-surface-2/60">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface-2 text-lg">{a.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{a.name}</div>
              <div className="text-[13px] text-muted">
                {ACCOUNT_KINDS[a.kind]?.label}
                {a.excludeFromTotal ? ' · hors total' : ''}
                {d.settings.defaultAccountId === a.id ? ' · par défaut' : ''}
              </div>
            </div>
            <Money value={bal.get(a.id) || 0} className="font-semibold" tone="auto" />
          </button>
        ))}
        {!accounts.length && <div className="p-4 text-sm text-muted">Aucun compte.</div>}
      </div>

      <SectionTitle
        action={
          <button type="button" onClick={() => openSheet({ kind: 'goal' })} className="flex items-center gap-1 text-sm font-semibold text-accent">
            <Plus className="h-4 w-4" /> Objectif
          </button>
        }
      >
        Objectifs
      </SectionTitle>
      {goals.length === 0 ? (
        <div className="card">
          <Empty icon={<Target />} title="Un projet en tête ?" body="Voyage, fonds d’urgence, voiture… Fixez un montant et une date, l’app calcule l’effort mensuel." action={<Button variant="primary" onClick={() => openSheet({ kind: 'goal' })}>Créer un objectif</Button>} />
        </div>
      ) : (
        <div className="space-y-3">
          {goals.map((g) => {
            const p = goalProgress(d, g);
            return (
              <div key={g.id} className="card p-4">
                <button type="button" onClick={() => openSheet({ kind: 'goal', goalId: g.id })} className="w-full text-left">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-2xl bg-surface-2 text-xl">{g.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{g.name}</div>
                      <div className="text-[13px] text-muted">
                        <Money value={p.saved} /> sur <Money value={g.target} />
                      </div>
                    </div>
                    <div className="title text-lg">{Math.round(p.pct * 100)} %</div>
                  </div>
                  <div className="mt-3">
                    <Bar value={p.pct} color="var(--savings)" height={8} />
                  </div>
                  <div className="mt-2 text-[13px] text-ink-2">
                    {p.done ? (
                      <span className="font-semibold text-good">Objectif atteint 🎉</span>
                    ) : p.neededMonthly !== null ? (
                      <span className={p.onTrack ? '' : 'font-semibold text-warn'}>
                        <Money value={p.neededMonthly} /> / mois jusqu’à {monthLabel(g.deadline!.slice(0, 7))}
                        {p.onTrack === false && ' · en retard'}
                      </span>
                    ) : p.etaMonth ? (
                      <span>Atteint vers {monthLabel(p.etaMonth)} au rythme actuel</span>
                    ) : (
                      <span className="text-muted">Ajoutez une date cible pour connaître l’effort mensuel.</span>
                    )}
                  </div>
                </button>
                {!p.done && (
                  <div className="mt-3 flex gap-2">
                    <Button variant="soft" className="flex-1" onClick={() => openSheet({ kind: 'contribute', goalId: g.id })}>
                      Verser
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
