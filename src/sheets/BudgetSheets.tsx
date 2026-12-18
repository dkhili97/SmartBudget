import { ArrowDown, ArrowUp, ArrowRightLeft, Archive, Check, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { GROUP_ORDER, GROUPS, STRATEGIES } from '../core/defaults';
import { computeMonth, envelopeFlows, knownMonths, txOfMonth } from '../core/engine';
import { monthLabel } from '../core/format';
import type { Group, StrategyId } from '../core/types';
import { addMonths, currentMonth } from '../core/util';
import { TxRow } from '../screens/Activity';
import {
  applyStrategy,
  archiveEnvelope,
  deleteEnvelope,
  moveBudget,
  reorderEnvelope,
  setAllocation,
  setIncome,
  upsertEnvelope,
} from '../state/actions';
import { closeSheet, openSheet, setMonth, toast, useData, useUi } from '../state/store';
import { AmountInput, Bar, Button, confirmDialog, Label, Money, parseAmount, Segmented, Select, Sheet, TextInput, Toggle } from '../ui/kit';

const EMOJIS = ['🏠', '💡', '🛒', '🚕', '⛽', '💊', '🎒', '👶', '🐾', '📱', '☕', '🍽️', '🎬', '🛍️', '🎁', '✈️', '🏋️', '💇', '🛟', '🎯', '💰', '📈', '🚗', '🕌', '📚', '🧾', '🔧', '📌'];

export function EnvelopeSheet({ envelopeId, group }: { envelopeId?: string; group?: Group }) {
  const d = useData();
  const { month } = useUi();
  const env = envelopeId ? d.envelopes.find((e) => e.id === envelopeId) : undefined;
  const plan = computeMonth(d, month).plan;
  const [name, setName] = useState(env?.name || '');
  const [g, setG] = useState<Group>(env?.group || group || 'needs');
  const [icon, setIcon] = useState(env?.icon || '📌');
  const [rollover, setRollover] = useState(env?.rollover ?? g === 'savings');
  const [amount, setAmount] = useState(env ? String(plan.allocations[env.id] || '') : '');

  const save = () => {
    if (!name.trim()) return;
    upsertEnvelope({ id: env?.id, name: name.trim(), group: g, icon, rollover }, month, parseAmount(amount));
    toast(env ? 'Enveloppe mise à jour' : 'Enveloppe créée');
    closeSheet();
  };

  return (
    <Sheet
      title={env ? 'Modifier l’enveloppe' : 'Nouvelle enveloppe'}
      footer={
        <div className="flex gap-2">
          {env && (
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (await confirmDialog({ title: `Supprimer « ${env.name} » ?`, body: 'Si elle contient des opérations, elle sera archivée pour garder l’historique.', confirm: 'Supprimer', danger: true })) {
                  deleteEnvelope(env.id);
                  closeSheet();
                }
              }}
            />
          )}
          {env?.archived && (
            <Button
              onClick={() => {
                archiveEnvelope(env.id, false);
                closeSheet();
              }}
            >
              Désarchiver
            </Button>
          )}
          <Button variant="primary" full disabled={!name.trim()} onClick={save}>
            Enregistrer
          </Button>
        </div>
      }
    >
      <Label>Nom</Label>
      <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Internet, Enfants, Voiture" autoFocusSheet={!env} />
      <Label>Type</Label>
      <Segmented value={g} onChange={setG} options={GROUP_ORDER.map((x) => ({ value: x, label: GROUPS[x].label }))} />
      <p className="mt-1.5 text-[12px] text-muted">{GROUPS[g].desc}</p>
      <Label hint={monthLabel(month)}>Budget du mois</Label>
      <AmountInput value={amount} onChange={setAmount} />
      <Label>Icône</Label>
      <div className="flex flex-wrap gap-1.5">
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => setIcon(e)} className={`grid h-10 w-10 place-items-center rounded-xl text-lg ${icon === e ? 'bg-accent-soft ring-2 ring-accent' : 'bg-surface-2'}`}>
            {e}
          </button>
        ))}
      </div>
      <Toggle checked={rollover} onChange={setRollover} label="Reporter le reste au mois suivant" hint="Idéal pour factures irrégulières, santé, épargne. Un dépassement est aussi reporté." />
    </Sheet>
  );
}

export function EnvelopeDetailSheet({ envelopeId }: { envelopeId: string }) {
  const d = useData();
  const { month } = useUi();
  const env = d.envelopes.find((e) => e.id === envelopeId);
  const m = computeMonth(d, month);
  const row = m.envelopes.find((r) => r.env.id === envelopeId);
  const [amount, setAmount] = useState(String(m.plan.allocations[envelopeId] || 0).replace('.', ','));
  const txs = useMemo(() => txOfMonth(d, month).filter((t) => t.envelopeId === envelopeId).sort((a, b) => b.date.localeCompare(a.date)), [d, month, envelopeId]);
  const hist = useMemo(() => {
    const out: Array<{ ym: string; spent: number; budget: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const ym = addMonths(month, -i);
      const f = envelopeFlows(d, ym).get(envelopeId);
      out.push({ ym, spent: f?.spent || 0, budget: (f?.allocated || 0) + (f?.carryIn || 0) });
    }
    return out;
  }, [d, month, envelopeId]);
  if (!env || !row) return null;
  const max = Math.max(1, ...hist.map((h) => Math.max(h.spent, h.budget)));
  const dirty = parseAmount(amount) !== (m.plan.allocations[envelopeId] || 0);

  return (
    <Sheet title={`${env.icon} ${env.name}`} tall>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ['Budget', row.budget],
          [env.group === 'savings' ? 'Versé' : 'Dépensé', row.spent],
          ['Disponible', row.available],
        ].map(([l, v]) => (
          <div key={l as string} className="rounded-2xl bg-surface-2 px-2 py-3">
            <div className="text-[12px] text-muted">{l}</div>
            <Money value={v as number} className={`font-semibold ${(v as number) < 0 ? 'text-bad' : ''}`} />
          </div>
        ))}
      </div>
      <div className="mt-3">
        <Bar value={row.budget > 0 ? row.spent / row.budget : 0} color={`var(--${env.group})`} over={row.status === 'over'} marker={m.phase === 'current' && env.group !== 'savings' ? m.dayIndex / m.dim : undefined} height={10} />
      </div>
      {row.carryIn !== 0 && (
        <p className="mt-2 text-[13px] text-muted">
          Dont report du mois précédent : <Money value={row.carryIn} sign />
        </p>
      )}

      <Label hint={m.plan.inherited ? 'repris du mois précédent' : undefined}>Allocation de {monthLabel(month)}</Label>
      <div className="flex gap-2">
        <div className="flex-1">
          <AmountInput value={amount} onChange={setAmount} />
        </div>
        <Button
          variant="primary"
          disabled={!dirty}
          icon={<Check className="h-4 w-4" />}
          onClick={() => {
            setAllocation(month, envelopeId, parseAmount(amount));
            toast('Allocation mise à jour');
          }}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {row.available < 0 && (
          <Button variant="soft" icon={<ArrowRightLeft className="h-4 w-4" />} onClick={() => openSheet({ kind: 'move', toEnvelopeId: envelopeId, amount: -row.available })}>
            Couvrir <Money value={-row.available} />
          </Button>
        )}
        {row.available > 0 && (
          <Button icon={<ArrowRightLeft className="h-4 w-4" />} onClick={() => openSheet({ kind: 'move', fromEnvelopeId: envelopeId })}>
            Déplacer du budget
          </Button>
        )}
        <Button variant="ghost" icon={<ArrowUp className="h-4 w-4" />} onClick={() => reorderEnvelope(envelopeId, -1)} />
        <Button variant="ghost" icon={<ArrowDown className="h-4 w-4" />} onClick={() => reorderEnvelope(envelopeId, 1)} />
        <Button variant="ghost" onClick={() => openSheet({ kind: 'envelope', envelopeId })}>
          Modifier
        </Button>
        {!env.archived && (
          <Button
            variant="ghost"
            icon={<Archive className="h-4 w-4" />}
            onClick={async () => {
              if (await confirmDialog({ title: 'Archiver cette enveloppe ?', body: 'Elle disparaît du budget mais l’historique reste intact.', confirm: 'Archiver' })) {
                archiveEnvelope(envelopeId);
                closeSheet();
              }
            }}
          />
        )}
      </div>

      <Label>6 derniers mois</Label>
      <div className="flex h-24 items-end gap-2 rounded-2xl bg-surface-2 p-3">
        {hist.map((h) => (
          <div key={h.ym} className="flex flex-1 flex-col items-center gap-1">
            <div className="relative flex h-14 w-full items-end justify-center">
              <div className="absolute bottom-0 w-full rounded border border-dashed border-muted/50" style={{ height: `${(h.budget / max) * 100}%` }} />
              <div className="w-1/2 rounded-sm" style={{ height: `${(h.spent / max) * 100}%`, background: h.spent > h.budget ? 'var(--bad)' : `var(--${env.group})` }} />
            </div>
            <span className="text-[10px] text-muted">{monthLabel(h.ym, true)}</span>
          </div>
        ))}
      </div>

      <Label>Opérations du mois</Label>
      {txs.length ? (
        <div className="card divide-y divide-line overflow-hidden">
          {txs.map((t) => (
            <TxRow key={t.id} tx={t} showDate />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">Aucune opération.</p>
      )}
      <Button variant="soft" full className="mt-3" onClick={() => openSheet({ kind: 'tx', preset: { envelopeId, type: env.group === 'savings' ? 'expense' : 'expense' } })}>
        Ajouter une dépense ici
      </Button>
    </Sheet>
  );
}

export function MoveSheet({ toEnvelopeId, fromEnvelopeId, amount: initial }: { toEnvelopeId?: string; fromEnvelopeId?: string; amount?: number }) {
  const d = useData();
  const { month } = useUi();
  const m = computeMonth(d, month);
  const rows = m.envelopes.filter((r) => !r.env.archived);
  const bestSource = rows.filter((r) => r.env.id !== toEnvelopeId && r.available > 0).sort((a, b) => (a.env.group === 'wants' ? -1 : 1) - (b.env.group === 'wants' ? -1 : 1) || b.available - a.available)[0];
  const [from, setFrom] = useState(fromEnvelopeId || bestSource?.env.id || '');
  const [to, setTo] = useState(toEnvelopeId || rows.find((r) => r.env.id !== fromEnvelopeId)?.env.id || '');
  const [amount, setAmount] = useState(initial ? String(Math.round(initial * 1000) / 1000).replace('.', ',') : '');
  const fromRow = rows.find((r) => r.env.id === from);
  const val = parseAmount(amount);
  return (
    <Sheet
      title="Déplacer du budget"
      footer={
        <Button
          variant="primary"
          full
          disabled={!from || !to || from === to || val <= 0}
          onClick={() => {
            moveBudget(month, from, to, val);
            toast('Budget déplacé');
            closeSheet();
          }}
        >
          Déplacer
        </Button>
      }
    >
      <p className="text-sm text-ink-2">Le total du budget ne change pas : vous prenez dans une enveloppe pour en remplir une autre.</p>
      <Label hint={fromRow ? <>disponible <Money value={fromRow.available} /></> : undefined}>Depuis</Label>
      <Select value={from} onChange={setFrom}>
        {rows.map((r) => (
          <option key={r.env.id} value={r.env.id}>
            {r.env.icon} {r.env.name}
          </option>
        ))}
      </Select>
      <Label>Vers</Label>
      <Select value={to} onChange={setTo}>
        {rows.map((r) => (
          <option key={r.env.id} value={r.env.id}>
            {r.env.icon} {r.env.name}
          </option>
        ))}
      </Select>
      <Label>Montant</Label>
      <AmountInput value={amount} onChange={setAmount} autoFocus />
      {fromRow && val > fromRow.available && <p className="mt-2 text-[13px] text-warn">L’enveloppe source passera en négatif.</p>}
    </Sheet>
  );
}

export function PlanSheet() {
  const d = useData();
  const { month } = useUi();
  const m = computeMonth(d, month);
  const [income, setInc] = useState(String(m.plannedIncome || '').replace('.', ','));
  const [strategy, setStrategy] = useState<StrategyId>(m.plan.strategy);
  const [ratios, setRatios] = useState(m.plan.ratios);
  const [refill, setRefill] = useState(false);
  const total = ratios.needs + ratios.wants + ratios.savings;

  const pick = (s: StrategyId) => {
    setStrategy(s);
    if (s !== 'custom') setRatios(STRATEGIES[s].ratios);
  };
  const setR = (k: keyof typeof ratios, v: number) => {
    setStrategy('custom');
    setRatios({ ...ratios, [k]: v });
  };

  return (
    <Sheet
      title={`Plan · ${monthLabel(month)}`}
      footer={
        <Button
          variant="primary"
          full
          disabled={total !== 100}
          onClick={() => {
            setIncome(month, parseAmount(income));
            applyStrategy(month, strategy, ratios, refill);
            toast('Plan du mois enregistré');
            closeSheet();
          }}
        >
          {total !== 100 ? `Total ${total} % (doit faire 100 %)` : 'Enregistrer'}
        </Button>
      }
    >
      <Label hint={m.receivedIncome > 0 ? <>reçu ce mois : <Money value={m.receivedIncome} /></> : undefined}>Revenu prévu</Label>
      <AmountInput value={income} onChange={setInc} big autoFocus />
      <p className="mt-1.5 text-[12px] text-muted">Si vous enregistrez vos revenus (salaire, primes), le plus élevé des deux sert de base au budget.</p>

      <Label>Stratégie</Label>
      <div className="grid grid-cols-2 gap-2">
        {([...Object.keys(STRATEGIES), 'custom'] as StrategyId[]).map((s) => (
          <button key={s} type="button" onClick={() => pick(s)} className={`rounded-2xl border-2 p-3 text-left ${strategy === s ? 'border-accent bg-accent-soft' : 'border-line'}`}>
            <div className="font-semibold">{s === 'custom' ? 'Personnalisée' : STRATEGIES[s as keyof typeof STRATEGIES].label}</div>
            <div className="num text-[12px] text-muted">{s === 'custom' ? 'vos ratios' : STRATEGIES[s as keyof typeof STRATEGIES].hint.split('—')[0]}</div>
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {GROUP_ORDER.map((g) => (
          <div key={g}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="flex items-center gap-2 font-medium">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: GROUPS[g].color }} />
                {GROUPS[g].label}
              </span>
              <span className="num font-semibold">
                {ratios[g]} % · <Money value={(parseAmount(income) * ratios[g]) / 100} />
              </span>
            </div>
            <input type="range" min={0} max={90} step={5} value={ratios[g]} onChange={(e) => setR(g, Number(e.target.value))} className="w-full accent-[var(--accent)]" />
          </div>
        ))}
      </div>
      <Toggle checked={refill} onChange={setRefill} label="Recalculer toutes les enveloppes" hint="Répartit automatiquement le revenu selon ces ratios" />
    </Sheet>
  );
}

export function MonthsSheet() {
  const d = useData();
  const { month } = useUi();
  const months = knownMonths(d);
  const cm = currentMonth();
  const list = Array.from(new Set([addMonths(cm, 1), ...months])).sort().reverse();
  return (
    <Sheet title="Choisir un mois">
      <div className="card divide-y divide-line overflow-hidden">
        {list.map((ym) => {
          const s = computeMonth(d, ym);
          return (
            <button
              key={ym}
              type="button"
              onClick={() => {
                setMonth(ym);
                closeSheet();
              }}
              className={`flex w-full items-center gap-3 px-4 py-3 text-left ${ym === month ? 'bg-accent-soft' : ''}`}
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {monthLabel(ym)}
                  {ym === cm && <span className="ml-2 text-[12px] font-semibold text-accent">en cours</span>}
                </div>
                <div className="text-[13px] text-muted">
                  {s.txCount} opérations · dépensé <Money value={s.consumption} />
                </div>
              </div>
              <Money value={s.remaining} className={`font-semibold ${s.remaining < 0 ? 'text-bad' : ''}`} />
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-muted">Chaque mois reprend automatiquement le budget du précédent. Les enveloppes avec report transmettent leur reste.</p>
    </Sheet>
  );
}
