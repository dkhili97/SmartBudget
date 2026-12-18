import { ArrowLeftRight, Download, ListOrdered, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { dayLabel, shortDate } from '../core/format';
import type { Transaction } from '../core/types';
import { normalizeText, today } from '../core/util';
import { exportCsv } from '../services/backup';
import { openSheet, useData, useUi } from '../state/store';
import { Chip, Empty, IconButton, Money, useFmt } from '../ui/kit';

type Filter = 'all' | 'expense' | 'income' | 'transfer';

export function Activity() {
  const d = useData();
  const { month } = useUi();
  const f = useFmt();
  const [q, setQ] = useState('');
  const [type, setType] = useState<Filter>('all');
  const [env, setEnv] = useState<string>('');
  const [allTime, setAllTime] = useState(false);

  const list = useMemo(() => {
    const nq = normalizeText(q);
    const envName = new Map(d.envelopes.map((e) => [e.id, normalizeText(e.name)]));
    return d.transactions
      .filter((t) => (allTime || nq ? true : t.date.startsWith(month)))
      .filter((t) => type === 'all' || t.type === type)
      .filter((t) => !env || t.envelopeId === env)
      .filter((t) => {
        if (!nq) return true;
        const hay = `${normalizeText(t.desc)} ${normalizeText(t.notes || '')} ${envName.get(t.envelopeId || '') || ''} ${t.amount}`;
        return nq.split(' ').every((w) => hay.includes(w));
      })
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  }, [d.transactions, d.envelopes, q, type, env, month, allTime]);

  const groups = useMemo(() => {
    const out: Array<{ date: string; items: Transaction[]; net: number }> = [];
    for (const t of list.slice(0, 600)) {
      let g = out[out.length - 1];
      if (!g || g.date !== t.date) out.push((g = { date: t.date, items: [], net: 0 }));
      g.items.push(t);
      g.net += t.type === 'expense' ? -t.amount : t.type === 'income' ? t.amount : 0;
    }
    return out;
  }, [list]);

  const totalOut = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const totalIn = list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const usedEnvelopes = d.envelopes.filter((e) => !e.archived);

  return (
    <div className="pt-1">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-2xl bg-surface px-3 ring-1 ring-line">
          <Search className="h-4 w-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (tout l’historique)" className="min-w-0 flex-1 bg-transparent py-3 outline-none placeholder:text-muted" />
          {q && (
            <button type="button" aria-label="Effacer" onClick={() => setQ('')}>
              <X className="h-4 w-4 text-muted" />
            </button>
          )}
        </div>
        <IconButton label="Exporter en CSV (Excel)" onClick={() => exportCsv()} className="bg-surface ring-1 ring-line">
          <Download className="h-5 w-5" />
        </IconButton>
      </div>

      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
        <Chip active={!allTime} onClick={() => setAllTime(false)}>
          Ce mois
        </Chip>
        <Chip active={allTime} onClick={() => setAllTime(true)}>
          Tout
        </Chip>
        <span className="mx-1 w-px shrink-0 bg-line" />
        {(['all', 'expense', 'income', 'transfer'] as Filter[]).map((t) => (
          <Chip key={t} active={type === t} onClick={() => setType(t)}>
            {{ all: 'Toutes', expense: 'Dépenses', income: 'Revenus', transfer: 'Virements' }[t]}
          </Chip>
        ))}
      </div>
      <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4">
        <Chip active={!env} onClick={() => setEnv('')}>
          Toutes enveloppes
        </Chip>
        {usedEnvelopes.map((e) => (
          <Chip key={e.id} active={env === e.id} onClick={() => setEnv(env === e.id ? '' : e.id)}>
            {e.icon} {e.name}
          </Chip>
        ))}
      </div>

      <div className="mt-4 flex justify-between px-1 text-sm text-muted">
        <span>
          {list.length} opération{list.length > 1 ? 's' : ''}
        </span>
        <span className="num">
          <span className="text-bad">−{f(totalOut)}</span> · <span className="text-good">+{f(totalIn)}</span>
        </span>
      </div>

      {groups.length === 0 ? (
        <Empty icon={<ListOrdered />} title="Aucune opération" body={q ? 'Rien ne correspond à cette recherche.' : 'Ajoutez votre première dépense avec le bouton +.'} />
      ) : (
        <div className="mt-2 space-y-4">
          {groups.map((g) => (
            <section key={g.date}>
              <div className="mb-1.5 flex justify-between px-1 text-[13px] font-semibold text-muted">
                <span>{dayLabel(g.date, today())}</span>
                <span className="num">{f(g.net, { sign: true })}</span>
              </div>
              <div className="card divide-y divide-line overflow-hidden">
                {g.items.map((t) => (
                  <TxRow key={t.id} tx={t} />
                ))}
              </div>
            </section>
          ))}
          {list.length > 600 && <p className="py-4 text-center text-sm text-muted">Affinez la recherche pour voir plus d’opérations.</p>}
        </div>
      )}
    </div>
  );
}

export function TxRow({ tx, showDate }: { tx: Transaction; showDate?: boolean }) {
  const d = useData();
  const env = tx.envelopeId ? d.envelopes.find((e) => e.id === tx.envelopeId) : undefined;
  const acc = tx.accountId ? d.accounts.find((a) => a.id === tx.accountId) : undefined;
  const to = tx.toAccountId ? d.accounts.find((a) => a.id === tx.toAccountId) : undefined;
  const goal = tx.goalId ? d.goals.find((g) => g.id === tx.goalId) : undefined;
  const sub =
    tx.type === 'transfer'
      ? `${acc?.name || '?'} → ${to?.name || '?'}`
      : [env ? env.name : tx.type === 'income' ? 'Revenu' : 'Sans enveloppe', goal ? `🎯 ${goal.name}` : '', acc?.name].filter(Boolean).join(' · ');
  return (
    <button type="button" onClick={() => openSheet({ kind: 'tx', txId: tx.id })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2/60">
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-lg">
        {tx.type === 'transfer' ? <ArrowLeftRight className="h-4 w-4 text-ink-2" /> : env?.icon || (tx.type === 'income' ? '💸' : '•')}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{tx.desc}</div>
        <div className="truncate text-[13px] text-muted">
          {showDate ? `${shortDate(tx.date)} · ` : tx.time ? `${tx.time} · ` : ''}
          {sub}
        </div>
      </div>
      <Money
        value={tx.type === 'expense' ? -tx.amount : tx.amount}
        sign={tx.type === 'income'}
        className={`shrink-0 font-semibold ${tx.type === 'income' ? 'text-good' : tx.type === 'transfer' ? 'text-muted' : ''}`}
      />
    </button>
  );
}
