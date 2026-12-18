import { Camera, Copy, ImageUp, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildCategorizer, type ParsedEntry } from '../core/categorize';
import { GROUP_ORDER, GROUPS } from '../core/defaults';
import { shortDate } from '../core/format';
import type { Transaction, TxType } from '../core/types';
import { nowTime, today } from '../core/util';
import { aiReady, scanReceipt } from '../services/ai';
import { imageToBase64, pickFile } from '../services/native';
import { addTransaction, addTransactions, deleteTransaction, duplicateTransaction, updateTransaction, upsertPreset } from '../state/actions';
import { closeSheet, openSheet, toast, useData } from '../state/store';
import { quickDraft } from '../screens/Home';
import { AmountInput, Button, confirmDialog, Label, Money, parseAmount, evalMath, Segmented, Select, Sheet, Spinner, TextInput, Toggle } from '../ui/kit';

export function TxSheet({ txId, preset, mode }: { txId?: string; preset?: Partial<Transaction>; mode?: TxType }) {
  const d = useData();
  const existing = txId ? d.transactions.find((t) => t.id === txId) : undefined;
  const init = existing || preset || {};
  const [type, setType] = useState<TxType>((init.type as TxType) || mode || 'expense');
  const [amount, setAmount] = useState(init.amount ? String(init.amount).replace('.', ',') : '');
  const [desc, setDesc] = useState(init.desc || '');
  const [envelopeId, setEnvelopeId] = useState<string | undefined>(init.envelopeId);
  const [envTouched, setEnvTouched] = useState(!!init.envelopeId);
  const [accountId, setAccountId] = useState<string | undefined>(init.accountId ?? d.settings.defaultAccountId);
  const [toAccountId, setToAccountId] = useState<string | undefined>(init.toAccountId ?? d.accounts.find((a) => !a.archived && a.id !== (init.accountId ?? d.settings.defaultAccountId))?.id);
  const [goalId, setGoalId] = useState<string | undefined>(init.goalId);
  const [date, setDate] = useState(init.date || today());
  const [time, setTime] = useState(init.time || nowTime());
  const [notes, setNotes] = useState(init.notes || '');
  const [asPreset, setAsPreset] = useState(false);
  const [more, setMore] = useState(!!(init.notes || init.goalId));

  const cat = useMemo(() => buildCategorizer(d), [d.transactions.length]);
  const envs = d.envelopes.filter((e) => !e.archived || e.id === envelopeId);
  const accounts = d.accounts.filter((a) => !a.archived || a.id === accountId || a.id === toAccountId);
  const goals = d.goals.filter((g) => !g.archived || g.id === goalId);
  const pastDescs = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of [...d.transactions].sort((a, b) => b.date.localeCompare(a.date))) {
      const k = t.desc.toLowerCase();
      if (!seen.has(k)) seen.add(k), out.push(t.desc);
      if (out.length > 80) break;
    }
    return out;
  }, [d.transactions.length]);

  const onDesc = (v: string) => {
    setDesc(v);
    if (!envTouched && type === 'expense') {
      const s = cat.suggest(v);
      if (s.envelopeId) setEnvelopeId(s.envelopeId);
    }
  };

  const value = evalMath(amount) ?? parseAmount(amount);
  const canSave = value > 0 && (type !== 'transfer' || (accountId && toAccountId && accountId !== toAccountId));

  const save = () => {
    if (!canSave) return;
    const payload = {
      type,
      amount: value,
      desc: desc.trim(),
      date,
      time,
      envelopeId: type === 'transfer' ? undefined : envelopeId,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      goalId: type === 'transfer' ? undefined : goalId,
      notes: notes.trim() || undefined,
      source: existing?.source || preset?.source || ('manual' as const),
    };
    if (existing) {
      updateTransaction(existing.id, payload);
      toast('Opération modifiée');
    } else {
      addTransaction(payload);
      const env = envelopeId ? d.envelopes.find((e) => e.id === envelopeId) : undefined;
      toast(type === 'expense' ? `${value.toString().replace('.', ',')} ${d.settings.currency} · ${env?.name || 'sans enveloppe'}` : 'Opération ajoutée');
    }
    if (asPreset && desc.trim()) upsertPreset({ label: desc.trim(), amount: value, envelopeId, icon: envs.find((e) => e.id === envelopeId)?.icon || '⭐' });
    closeSheet();
  };

  return (
    <Sheet
      title={existing ? 'Modifier l’opération' : type === 'income' ? 'Nouveau revenu' : type === 'transfer' ? 'Virement entre comptes' : 'Nouvelle dépense'}
      footer={
        <div className="flex gap-2">
          {existing && (
            <>
              <Button
                variant="danger"
                icon={<Trash2 className="h-4 w-4" />}
                onClick={async () => {
                  if (await confirmDialog({ title: 'Supprimer cette opération ?', confirm: 'Supprimer', danger: true })) {
                    deleteTransaction(existing.id);
                    closeSheet();
                  }
                }}
              />
              <Button
                icon={<Copy className="h-4 w-4" />}
                onClick={() => {
                  duplicateTransaction(existing.id);
                  closeSheet();
                }}
              />
            </>
          )}
          <Button variant="primary" full disabled={!canSave} onClick={save}>
            {existing ? 'Enregistrer' : 'Ajouter'}
          </Button>
        </div>
      }
    >
      {!existing && (
        <Segmented
          value={type}
          onChange={(v) => setType(v)}
          options={[
            { value: 'expense', label: 'Dépense' },
            { value: 'income', label: 'Revenu' },
            { value: 'transfer', label: 'Virement' },
          ]}
        />
      )}

      {!existing && type === 'expense' && d.presets.length > 0 && (
        <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
          {d.presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setAmount(String(p.amount).replace('.', ','));
                setDesc(p.label);
                if (p.envelopeId) {
                  setEnvelopeId(p.envelopeId);
                  setEnvTouched(true);
                }
              }}
              className="pressable flex shrink-0 items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm"
            >
              <span>{p.icon}</span>
              {p.label}
              <span className="num text-muted">{p.amount}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-3">
        <AmountInput value={amount} onChange={setAmount} big autoFocus={!existing} />
      </div>

      {type !== 'transfer' && (
        <>
          <Label>Description</Label>
          <TextInput value={desc} onChange={(e) => onDesc(e.target.value)} list="sb-descs" placeholder={type === 'income' ? 'Salaire, prime, remboursement…' : 'Courses, café, taxi…'} />
          <datalist id="sb-descs">
            {pastDescs.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>

          <Label hint={type === 'income' ? 'facultatif : remboursement' : !envTouched && envelopeId ? 'suggérée' : undefined}>Enveloppe</Label>
          <div className="space-y-2">
            {type === 'income' && (
              <button
                type="button"
                onClick={() => {
                  setEnvelopeId(undefined);
                  setEnvTouched(true);
                }}
                className={`rounded-full border px-3 py-1.5 text-sm ${!envelopeId ? 'border-transparent bg-ink text-bg' : 'border-line'}`}
              >
                Revenu du mois
              </button>
            )}
            {GROUP_ORDER.map((g) => {
              const list = envs.filter((e) => e.group === g);
              if (!list.length) return null;
              return (
                <div key={g} className="flex flex-wrap gap-1.5">
                  {list.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => {
                        setEnvelopeId(envelopeId === e.id ? undefined : e.id);
                        setEnvTouched(true);
                      }}
                      className={`pressable flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${envelopeId === e.id ? 'border-transparent text-white' : 'border-line bg-surface'}`}
                      style={envelopeId === e.id ? { background: GROUPS[g].color } : undefined}
                    >
                      <span>{e.icon}</span>
                      {e.name}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}

      {type === 'transfer' ? (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Depuis</Label>
            <Select value={accountId || ''} onChange={setAccountId}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.icon} {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>Vers</Label>
            <Select value={toAccountId || ''} onChange={setToAccountId}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.icon} {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Motif</Label>
            <TextInput value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Virement" />
          </div>
        </div>
      ) : (
        <>
          <Label>{type === 'income' ? 'Sur le compte' : 'Payé avec'}</Label>
          <Select value={accountId || ''} onChange={(v) => setAccountId(v || undefined)}>
            <option value="">Aucun compte</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.icon} {a.name}
              </option>
            ))}
          </Select>
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label>Date</Label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} className="field" />
        </div>
        <div>
          <Label>Heure</Label>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="field" />
        </div>
      </div>

      {!more ? (
        <button type="button" onClick={() => setMore(true)} className="mt-4 text-sm font-semibold text-accent">
          + Note{type !== 'transfer' && goals.length ? ', objectif' : ''}
          {!existing ? ', raccourci' : ''}
        </button>
      ) : (
        <>
          {type !== 'transfer' && goals.length > 0 && (
            <>
              <Label hint="compte dans sa progression">Objectif lié</Label>
              <Select value={goalId || ''} onChange={(v) => setGoalId(v || undefined)}>
                <option value="">Aucun</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.icon} {g.name}
                  </option>
                ))}
              </Select>
            </>
          )}
          <Label>Note</Label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="field resize-none" />
          {!existing && type === 'expense' && <Toggle checked={asPreset} onChange={setAsPreset} label="Enregistrer comme raccourci" hint="Apparaît en haut pour une saisie en un geste" />}
        </>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Confirmation of entries parsed from natural language
// ---------------------------------------------------------------------------

export function QuickConfirmSheet() {
  const d = useData();
  const [items, setItems] = useState<ParsedEntry[]>(quickDraft.entries);
  const envs = d.envelopes.filter((e) => !e.archived);
  const save = () => {
    const accountId = d.settings.defaultAccountId;
    addTransactions(
      items.filter((i) => i.amount > 0).map((i) => ({ ...i, accountId, time: nowTime(), source: 'quick' as const })),
      items.length > 1 ? `${items.length} opérations ajoutées par saisie rapide` : undefined,
    );
    toast(items.length > 1 ? `${items.length} opérations ajoutées` : 'Opération ajoutée');
    closeSheet();
  };
  return (
    <Sheet
      title={`Vérifier ${items.length > 1 ? `${items.length} opérations` : 'l’opération'}`}
      footer={
        <Button variant="primary" full onClick={save} disabled={!items.length}>
          Tout ajouter
        </Button>
      }
    >
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="rounded-2xl bg-surface-2 p-3">
            <div className="flex items-center gap-2">
              <input
                value={it.desc}
                onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, desc: e.target.value } : x)))}
                className="min-w-0 flex-1 bg-transparent font-medium outline-none"
              />
              <span className={`num font-semibold ${it.type === 'income' ? 'text-good' : ''}`}>
                {it.type === 'income' ? '+' : '−'}
                <Money value={it.amount} />
              </span>
              <button type="button" aria-label="Retirer" onClick={() => setItems(items.filter((_, j) => j !== i))} className="text-muted">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              {it.type === 'expense' && (
                <select
                  value={it.envelopeId || ''}
                  onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, envelopeId: e.target.value || undefined } : x)))}
                  className="min-w-0 flex-1 rounded-xl bg-surface px-2 py-1.5 text-sm outline-none"
                >
                  <option value="">Sans enveloppe</option>
                  {envs.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.icon} {e.name}
                    </option>
                  ))}
                </select>
              )}
              <span className="rounded-xl bg-surface px-2 py-1.5 text-sm text-muted">{it.date === today() ? 'Aujourd’hui' : shortDate(it.date)}</span>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-muted">Astuce : « +1500 salaire », « courses 45,300 et pain 0,6 hier », « pharmacie 23 lundi ».</p>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Receipt scan (Gemini vision)
// ---------------------------------------------------------------------------

export function ReceiptSheet() {
  const d = useData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = aiReady(d);

  const go = async (capture: boolean) => {
    setError('');
    const file = await pickFile('image/*', capture ? 'environment' : undefined);
    if (!file) return;
    setBusy(true);
    try {
      const img = await imageToBase64(file);
      const r = await scanReceipt(d, img);
      closeSheet();
      openSheet({
        kind: 'tx',
        preset: { type: 'expense', amount: r.total, desc: r.merchant, date: r.date, envelopeId: r.envelopeId, notes: r.note, source: 'receipt' },
      });
    } catch (e: any) {
      setError(e?.message || 'Lecture du ticket impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Scanner un ticket">
      {!ready ? (
        <div className="py-4">
          <p className="text-ink-2">La lecture des tickets utilise Gemini. Ajoutez votre clé API gratuite pour l’activer.</p>
          <Button variant="primary" full className="mt-4" onClick={() => openSheet({ kind: 'settings', page: 'ai' })}>
            Configurer l’IA
          </Button>
        </div>
      ) : busy ? (
        <div className="flex flex-col items-center py-10">
          <Spinner className="h-8 w-8" />
          <p className="mt-3 text-ink-2">Lecture du ticket…</p>
        </div>
      ) : (
        <div className="py-2">
          <p className="text-ink-2">Photographiez un ticket ou une facture : montant, commerce, date et enveloppe sont remplis pour vous. Vous vérifiez avant d’enregistrer.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="primary" icon={<Camera className="h-4 w-4" />} onClick={() => go(true)}>
              Photo
            </Button>
            <Button icon={<ImageUp className="h-4 w-4" />} onClick={() => go(false)}>
              Galerie
            </Button>
          </div>
          {error && <p className="mt-3 rounded-xl bg-bad-soft p-3 text-sm text-bad">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}
