import { ArrowRight, CloudDownload, FileUp } from 'lucide-react';
import { useState } from 'react';
import { CURRENCIES, GROUPS, STRATEGIES, suggestAllocations } from '../core/defaults';
import type { StrategyId } from '../core/types';
import { currentMonth } from '../core/util';
import { importBackupFile, restoreData } from '../services/backup';
import { store, toast } from '../state/store';
import { AmountInput, Button, Label, parseAmount, Select, TextInput } from '../ui/kit';
import { LogoMark } from '../ui/Logo';
import { DriveRestorePanel } from '../sheets/Settings';

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('TND');
  const [income, setIncome] = useState('');
  const [strategy, setStrategy] = useState<Exclude<StrategyId, 'custom'>>('balanced');
  const [balance, setBalance] = useState('');
  const [showDrive, setShowDrive] = useState(false);

  const finish = () => {
    const inc = parseAmount(income);
    const ym = currentMonth();
    store.update(
      (d) => {
        const ratios = STRATEGIES[strategy].ratios;
        return {
          ...d,
          settings: { ...d.settings, userName: name.trim(), currency, onboarded: true },
          accounts: d.accounts.map((a, i) => (i === 0 ? { ...a, openingBalance: parseAmount(balance) } : a)),
          months: inc > 0 ? { ...d.months, [ym]: { income: inc, strategy, ratios, allocations: suggestAllocations(inc, ratios, d.envelopes) } } : d.months,
        };
      },
      { log: 'Bienvenue dans SmartBudget' },
    );
  };

  const restoreFile = async () => {
    try {
      const data = await importBackupFile();
      if (!data) return;
      await restoreData(data, 'Avant import (premier lancement)');
      toast('Sauvegarde restaurée');
    } catch (e: any) {
      toast(e?.message || 'Import impossible', { tone: 'error' });
    }
  };

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col px-6" style={{ paddingTop: 'calc(var(--safe-top) + 32px)', paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}>
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-accent' : 'bg-line'}`} />
        ))}
      </div>

      {step === 0 && (
        <div className="anim-rise flex flex-1 flex-col">
          <div className="mt-12">
            <LogoMark size={72} />
          </div>
          <h1 className="title mt-6 text-[32px]">Chaque dinar à sa place.</h1>
          <p className="mt-3 text-ink-2">SmartBudget répartit votre revenu en enveloppes, vous dit combien dépenser chaque jour et vous alerte avant les dépassements.</p>
          <Label>Votre prénom</Label>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Facultatif" autoComplete="given-name" />
          <div className="mt-auto space-y-2 pt-8">
            <Button variant="primary" full onClick={() => setStep(1)} icon={<ArrowRight className="h-4 w-4" />}>
              Commencer
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button full onClick={restoreFile} icon={<FileUp className="h-4 w-4" />}>
                Fichier
              </Button>
              <Button full onClick={() => setShowDrive((v) => !v)} icon={<CloudDownload className="h-4 w-4" />}>
                Google Drive
              </Button>
            </div>
            <p className="text-center text-[12px] text-muted">Déjà utilisateur ? Restaurez votre sauvegarde.</p>
            {showDrive && (
              <div className="card mt-2 p-3">
                <DriveRestorePanel />
              </div>
            )}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="anim-rise flex flex-1 flex-col">
          <h1 className="title mt-10 text-[28px]">Combien gagnez-vous par mois ?</h1>
          <p className="mt-2 text-ink-2">Le revenu net qui arrive sur votre compte. Modifiable à tout moment, mois par mois.</p>
          <Label>Revenu mensuel</Label>
          <AmountInput value={income} onChange={setIncome} big autoFocus />
          <Label>Devise</Label>
          <Select value={currency} onChange={setCurrency}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.label}
              </option>
            ))}
          </Select>
          <Label hint="facultatif">Solde actuel du compte courant</Label>
          <AmountInput value={balance} onChange={setBalance} />
          <div className="mt-auto flex gap-2 pt-8">
            <Button onClick={() => setStep(0)}>Retour</Button>
            <Button variant="primary" full onClick={() => setStep(2)}>
              Continuer
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="anim-rise flex flex-1 flex-col">
          <h1 className="title mt-10 text-[28px]">Choisissez votre rythme</h1>
          <p className="mt-2 text-ink-2">Votre revenu est partagé entre besoins, envies et épargne. Les enveloppes sont pré-remplies, vous ajusterez ensuite.</p>
          <div className="mt-5 space-y-2">
            {(Object.keys(STRATEGIES) as Array<keyof typeof STRATEGIES>).map((k) => {
              const s = STRATEGIES[k];
              const inc = parseAmount(income);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStrategy(k)}
                  className={`w-full rounded-2xl border-2 p-4 text-left transition-colors ${strategy === k ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}
                >
                  <div className="flex justify-between">
                    <span className="font-semibold">{s.label}</span>
                    <span className="num text-sm text-muted">{s.hint.split('—')[0]}</span>
                  </div>
                  <div className="mt-2 flex h-2 overflow-hidden rounded-full">
                    {(['needs', 'wants', 'savings'] as const).map((g) => (
                      <div key={g} style={{ width: `${s.ratios[g]}%`, background: GROUPS[g].color }} />
                    ))}
                  </div>
                  <div className="mt-1.5 text-[13px] text-ink-2">
                    {s.hint.split('—')[1]}
                    {inc > 0 && ` · ${Math.round((inc * s.ratios.savings) / 100)} ${currency} d’épargne / mois`}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-auto flex gap-2 pt-8">
            <Button onClick={() => setStep(1)}>Retour</Button>
            <Button variant="primary" full onClick={finish}>
              C’est parti
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
