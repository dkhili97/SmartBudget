import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ACCOUNT_KINDS } from '../core/defaults';
import { accountBalances, goalProgress } from '../core/engine';
import type { AccountKind } from '../core/types';
import { addMonths, currentMonth } from '../core/util';
import {
  contributeToGoal,
  deleteAccount,
  deleteGoal,
  deleteRecurring,
  reconcileAccount,
  updateSettings,
  upsertAccount,
  upsertGoal,
  upsertRecurring,
} from '../state/actions';
import { closeSheet, toast, useData } from '../state/store';
import type { Recurring } from '../core/types';
import { AmountInput, Button, confirmDialog, Label, Money, parseAmount, Segmented, Select, Sheet, TextInput, Toggle } from '../ui/kit';

export function AccountSheet({ accountId }: { accountId?: string }) {
  const d = useData();
  const a = accountId ? d.accounts.find((x) => x.id === accountId) : undefined;
  const bal = accountBalances(d);
  const current = a ? bal.get(a.id) || 0 : 0;
  const [name, setName] = useState(a?.name || '');
  const [kind, setKind] = useState<AccountKind>(a?.kind || 'checking');
  const [balance, setBalance] = useState(a ? String(current).replace('.', ',') : '');
  const [exclude, setExclude] = useState(!!a?.excludeFromTotal);
  const [isDefault, setIsDefault] = useState(a ? d.settings.defaultAccountId === a.id : !d.settings.defaultAccountId);

  const save = () => {
    if (!name.trim()) return;
    if (a) {
      upsertAccount({ id: a.id, name: name.trim(), kind, icon: ACCOUNT_KINDS[kind].icon, excludeFromTotal: exclude, archived: false });
      const target = parseAmount(balance);
      if (Math.abs(target - current) > 0.0005) reconcileAccount(a.id, current, target);
      if (isDefault) updateSettings({ defaultAccountId: a.id });
    } else {
      const id = upsertAccount({ name: name.trim(), kind, icon: ACCOUNT_KINDS[kind].icon, openingBalance: parseAmount(balance), excludeFromTotal: exclude });
      if (isDefault) updateSettings({ defaultAccountId: id });
    }
    toast(a ? 'Compte mis à jour' : 'Compte créé');
    closeSheet();
  };

  return (
    <Sheet
      title={a ? a.name : 'Nouveau compte'}
      footer={
        <div className="flex gap-2">
          {a && (
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (await confirmDialog({ title: `Supprimer « ${a.name} » ?`, body: 'S’il contient des opérations, il sera archivé.', confirm: 'Supprimer', danger: true })) {
                  deleteAccount(a.id);
                  closeSheet();
                }
              }}
            />
          )}
          <Button variant="primary" full disabled={!name.trim()} onClick={save}>
            Enregistrer
          </Button>
        </div>
      }
    >
      <Label>Nom</Label>
      <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : BIAT, Poste, Espèces" autoFocusSheet={!a} />
      <Label>Type</Label>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(ACCOUNT_KINDS) as AccountKind[]).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`rounded-2xl border-2 px-2 py-2.5 text-center text-sm ${kind === k ? 'border-accent bg-accent-soft' : 'border-line'}`}>
            <div className="text-lg">{ACCOUNT_KINDS[k].icon}</div>
            {ACCOUNT_KINDS[k].label}
          </button>
        ))}
      </div>
      <Label hint={a ? 'corrige l’écart avec votre banque' : undefined}>{a ? 'Solde réel aujourd’hui' : 'Solde de départ'}</Label>
      <AmountInput value={balance} onChange={setBalance} />
      <Toggle checked={isDefault} onChange={setIsDefault} label="Compte par défaut" hint="Proposé pour chaque nouvelle opération" />
      <Toggle checked={exclude} onChange={setExclude} label="Exclure du total" hint="Pour un compte bloqué ou une réserve à part" />
    </Sheet>
  );
}

export function GoalSheet({ goalId }: { goalId?: string }) {
  const d = useData();
  const g = goalId ? d.goals.find((x) => x.id === goalId) : undefined;
  const [name, setName] = useState(g?.name || '');
  const [icon, setIcon] = useState(g?.icon || '🎯');
  const [target, setTarget] = useState(g ? String(g.target).replace('.', ',') : '');
  const [start, setStart] = useState(g ? String(g.startAmount).replace('.', ',') : '');
  const [deadline, setDeadline] = useState(g?.deadline || '');
  const [monthly, setMonthly] = useState(g?.monthly ? String(g.monthly).replace('.', ',') : '');
  const p = g ? goalProgress(d, g) : null;
  const tgt = parseAmount(target);
  const months = deadline ? Math.max(1, (Number(deadline.slice(0, 4)) - Number(currentMonth().slice(0, 4))) * 12 + Number(deadline.slice(5, 7)) - Number(currentMonth().slice(5, 7)) + 1) : 0;
  const need = months ? Math.max(0, tgt - (p ? p.saved : parseAmount(start))) / months : 0;

  return (
    <Sheet
      title={g ? 'Modifier l’objectif' : 'Nouvel objectif'}
      footer={
        <div className="flex gap-2">
          {g && (
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (await confirmDialog({ title: 'Supprimer cet objectif ?', body: 'Les versements restent dans vos opérations.', confirm: 'Supprimer', danger: true })) {
                  deleteGoal(g.id);
                  closeSheet();
                }
              }}
            />
          )}
          <Button
            variant="primary"
            full
            disabled={!name.trim() || tgt <= 0}
            onClick={() => {
              upsertGoal({ id: g?.id, name: name.trim(), icon, target: tgt, startAmount: parseAmount(start), deadline: deadline || undefined, monthly: parseAmount(monthly) || undefined });
              toast(g ? 'Objectif mis à jour' : 'Objectif créé');
              closeSheet();
            }}
          >
            Enregistrer
          </Button>
        </div>
      }
    >
      <div className="flex gap-2">
        <select value={icon} onChange={(e) => setIcon(e.target.value)} className="field w-20 text-center text-xl" aria-label="Icône">
          {['🎯', '🛟', '✈️', '🏠', '🚗', '💍', '🎓', '💻', '📱', '🕋', '👶', '🏖️', '📈'].map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Voyage, Fonds d’urgence" autoFocusSheet={!g} />
      </div>
      <Label>Montant visé</Label>
      <AmountInput value={target} onChange={setTarget} />
      <Label hint="déjà mis de côté avant">Montant de départ</Label>
      <AmountInput value={start} onChange={setStart} />
      <Label>Date cible</Label>
      <input type="date" value={deadline} min={`${addMonths(currentMonth(), 0)}-01`} onChange={(e) => setDeadline(e.target.value)} className="field" />
      <Label hint="facultatif">Versement mensuel prévu</Label>
      <AmountInput value={monthly} onChange={setMonthly} />
      {need > 0 && (
        <p className="mt-3 rounded-2xl bg-accent-soft p-3 text-sm">
          Effort nécessaire : <Money value={need} className="font-semibold" /> par mois pendant {months} mois.
        </p>
      )}
    </Sheet>
  );
}

export function ContributeSheet({ goalId }: { goalId: string }) {
  const d = useData();
  const g = d.goals.find((x) => x.id === goalId);
  const savingsEnvs = d.envelopes.filter((e) => e.group === 'savings' && !e.archived);
  const [amount, setAmount] = useState(g?.monthly ? String(g.monthly).replace('.', ',') : '');
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [envelopeId, setEnvelopeId] = useState(savingsEnvs.find((e) => /projet|objectif/i.test(e.name))?.id || savingsEnvs[0]?.id || '');
  const [accountId, setAccountId] = useState(d.settings.defaultAccountId || '');
  if (!g) return null;
  const p = goalProgress(d, g);
  return (
    <Sheet
      title={`${g.icon} ${g.name}`}
      footer={
        <Button
          variant="primary"
          full
          disabled={parseAmount(amount) <= 0}
          onClick={() => {
            contributeToGoal(g.id, parseAmount(amount), envelopeId || undefined, accountId || undefined, mode === 'out');
            closeSheet();
          }}
        >
          {mode === 'in' ? 'Verser' : 'Retirer'}
        </Button>
      }
    >
      <p className="text-sm text-ink-2">
        <Money value={p.saved} className="font-semibold" /> sur <Money value={g.target} /> · reste <Money value={p.remaining} />
      </p>
      <div className="mt-3">
        <Segmented value={mode} onChange={setMode} options={[{ value: 'in', label: 'Versement' }, { value: 'out', label: 'Retrait' }]} />
      </div>
      <Label>Montant</Label>
      <AmountInput value={amount} onChange={setAmount} autoFocus />
      {mode === 'in' && savingsEnvs.length > 0 && (
        <>
          <Label hint="compte dans le budget du mois">Enveloppe d’épargne</Label>
          <Select value={envelopeId} onChange={setEnvelopeId}>
            <option value="">Aucune</option>
            {savingsEnvs.map((e) => (
              <option key={e.id} value={e.id}>
                {e.icon} {e.name}
              </option>
            ))}
          </Select>
        </>
      )}
      <Label>Compte</Label>
      <Select value={accountId} onChange={setAccountId}>
        <option value="">Aucun</option>
        {d.accounts
          .filter((a) => !a.archived)
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.icon} {a.name}
            </option>
          ))}
      </Select>
    </Sheet>
  );
}

export function RecurringSheet({ recurringId, preset }: { recurringId?: string; preset?: Partial<Recurring> }) {
  const d = useData();
  const r = recurringId ? d.recurring.find((x) => x.id === recurringId) : undefined;
  const init = r || preset || {};
  const [type, setType] = useState<'expense' | 'income'>(init.type || 'expense');
  const [name, setName] = useState(init.name || '');
  const [amount, setAmount] = useState(init.amount ? String(init.amount).replace('.', ',') : '');
  const [day, setDay] = useState(String(init.dayOfMonth || 1));
  const [envelopeId, setEnvelopeId] = useState(init.envelopeId || '');
  const [accountId, setAccountId] = useState(init.accountId || d.settings.defaultAccountId || '');
  const [remind, setRemind] = useState(init.remind ?? true);
  const [active, setActive] = useState(init.active ?? true);
  return (
    <Sheet
      title={r ? 'Modifier l’échéance' : 'Nouvelle échéance'}
      footer={
        <div className="flex gap-2">
          {r && (
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                if (await confirmDialog({ title: 'Supprimer cette échéance ?', confirm: 'Supprimer', danger: true })) {
                  deleteRecurring(r.id);
                  closeSheet();
                }
              }}
            />
          )}
          <Button
            variant="primary"
            full
            disabled={!name.trim() || parseAmount(amount) <= 0}
            onClick={() => {
              upsertRecurring({
                id: r?.id,
                type,
                name: name.trim(),
                amount: parseAmount(amount),
                dayOfMonth: Math.min(31, Math.max(1, Number(day) || 1)),
                envelopeId: envelopeId || undefined,
                accountId: accountId || undefined,
                remind,
                active,
              });
              toast('Échéance enregistrée');
              closeSheet();
            }}
          >
            Enregistrer
          </Button>
        </div>
      }
    >
      <Segmented value={type} onChange={setType} options={[{ value: 'expense', label: 'Facture / dépense' }, { value: 'income', label: 'Revenu fixe' }]} />
      <Label>Nom</Label>
      <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={type === 'income' ? 'Salaire' : 'Loyer, Internet, STEG…'} autoFocusSheet={!r && !preset} />
      <div className="grid grid-cols-[1fr_96px] gap-2">
        <div>
          <Label>Montant</Label>
          <AmountInput value={amount} onChange={setAmount} />
        </div>
        <div>
          <Label>Jour</Label>
          <input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, '').slice(0, 2))} className="field num text-center text-xl font-semibold" />
        </div>
      </div>
      {type === 'expense' && (
        <>
          <Label>Enveloppe</Label>
          <Select value={envelopeId} onChange={setEnvelopeId}>
            <option value="">Aucune</option>
            {d.envelopes
              .filter((e) => !e.archived)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.icon} {e.name}
                </option>
              ))}
          </Select>
        </>
      )}
      <Label>Compte</Label>
      <Select value={accountId} onChange={setAccountId}>
        <option value="">Aucun</option>
        {d.accounts
          .filter((a) => !a.archived)
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.icon} {a.name}
            </option>
          ))}
      </Select>
      {type === 'expense' && <Toggle checked={remind} onChange={setRemind} label="Me rappeler la veille" />}
      <Toggle checked={active} onChange={setActive} label="Active" hint="Désactivez au lieu de supprimer pour une pause" />
    </Sheet>
  );
}
