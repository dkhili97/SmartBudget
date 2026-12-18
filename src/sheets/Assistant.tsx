import { Check, SendHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { askAssistant, aiReady, type AssistantAction, type ChatTurn } from '../services/ai';
import { addTransaction, moveBudget, setAllocation, setIncome, upsertGoal } from '../state/actions';
import { openSheet, toast, useData, useUi } from '../state/store';
import { Button, IconButton, Money, RichText, Sheet, useOnline } from '../ui/kit';
import { nowTime, today } from '../core/util';

// Conversation survives closing the sheet during the session.
let memory: ChatTurn[] = [];

const SUGGESTIONS = ['Combien puis-je dépenser cette semaine ?', 'Où va mon argent ce mois-ci ?', 'Puis-je acheter un téléphone à 900 ?', 'Aide-moi à épargner 200 de plus'];

export function AssistantSheet({ prompt }: { prompt?: string }) {
  const d = useData();
  const { month } = useUi();
  const online = useOnline();
  const [turns, setTurns] = useState<ChatTurn[]>(memory);
  const [text, setText] = useState(prompt || '');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const ready = aiReady(d) && online;

  useEffect(() => {
    memory = turns;
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, busy]);

  const send = async (q = text) => {
    const question = q.trim();
    if (!question || busy) return;
    setText('');
    const next: ChatTurn[] = [...turns, { role: 'user', text: question }];
    setTurns(next);
    setBusy(true);
    try {
      const reply = await askAssistant(d, month, turns, question);
      setTurns([...next, reply]);
    } catch (e: any) {
      setTurns([...next, { role: 'assistant', text: `⚠️ ${e?.message || 'Erreur'}`, local: true }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      tall
      title={
        <span className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-accent" /> Assistant
          {!ready && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">{online ? 'hors-ligne (local)' : 'pas de réseau'}</span>}
        </span>
      }
      footer={
        <div className="flex items-end gap-2">
          {turns.length > 0 && (
            <IconButton label="Effacer la conversation" onClick={() => setTurns([])}>
              <Trash2 className="h-5 w-5" />
            </IconButton>
          )}
          <textarea
            data-autofocus=""
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder="Posez votre question…"
            className="field max-h-32 min-h-11 flex-1 resize-none py-2.5"
          />
          <button type="button" aria-label="Envoyer" disabled={!text.trim() || busy} onClick={() => send()} className="pressable grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent disabled:opacity-40">
            <SendHorizontal className="h-5 w-5" />
          </button>
        </div>
      }
    >
      {turns.length === 0 ? (
        <div className="pt-4">
          <p className="text-ink-2">Je connais votre budget, vos enveloppes, vos objectifs et vos échéances. Demandez-moi un conseil, ou de réorganiser votre budget : vous validez chaque changement.</p>
          {!aiReady(d) && (
            <div className="mt-4 rounded-2xl bg-info-soft p-4 text-sm">
              Sans clé Gemini, je réponds aux questions courantes avec le moteur local.{' '}
              <button type="button" className="font-semibold text-accent" onClick={() => openSheet({ kind: 'settings', page: 'ai' })}>
                Activer l’IA complète
              </button>
            </div>
          )}
          <div className="mt-4 flex flex-col gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} className="pressable rounded-2xl border border-line px-4 py-3 text-left text-sm">
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3 pt-2">
          {turns.map((t, i) =>
            t.role === 'user' ? (
              <div key={i} className="ml-10 rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-on-accent">
                {t.text}
              </div>
            ) : (
              <div key={i} className="mr-6">
                <div className="rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3 text-[15px]">
                  <RichText text={t.text} />
                </div>
                {t.actions && t.actions.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {t.actions.map((a, j) => (
                      <ActionCard key={j} action={a} />
                    ))}
                  </div>
                )}
              </div>
            ),
          )}
          {busy && (
            <div className="mr-6 flex gap-1 rounded-2xl bg-surface-2 px-4 py-4">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}
    </Sheet>
  );
}

function ActionCard({ action: a }: { action: AssistantAction }) {
  const d = useData();
  const { month } = useUi();
  const [done, setDone] = useState(false);
  const env = (id?: string) => d.envelopes.find((e) => e.id === id);
  const apply = () => {
    switch (a.type) {
      case 'set_allocation':
        setAllocation(month, a.envelopeId, a.amount);
        break;
      case 'move_budget':
        moveBudget(month, a.fromEnvelopeId, a.toEnvelopeId, a.amount);
        break;
      case 'set_income':
        setIncome(month, a.amount);
        break;
      case 'create_goal':
        upsertGoal({ name: a.goalName, target: a.target, deadline: a.deadline, monthly: a.monthly });
        break;
      case 'add_expense':
        addTransaction({ type: 'expense', amount: a.amount, desc: a.desc, envelopeId: a.envelopeId, date: a.date || today(), time: nowTime(), accountId: d.settings.defaultAccountId, source: 'ai' });
        break;
    }
    setDone(true);
    toast('Changement appliqué');
  };
  const detail =
    a.type === 'move_budget' ? (
      <>
        {env(a.fromEnvelopeId)?.name} → {env(a.toEnvelopeId)?.name} · <Money value={a.amount} />
      </>
    ) : a.type === 'set_allocation' ? (
      <>
        {env(a.envelopeId)?.name} = <Money value={a.amount} />
      </>
    ) : a.type === 'create_goal' ? (
      <>
        Objectif <Money value={a.target} />
        {a.deadline ? ` avant ${a.deadline}` : ''}
      </>
    ) : a.type === 'add_expense' ? (
      <>
        {a.desc} · <Money value={a.amount} />
      </>
    ) : (
      <>
        Revenu <Money value={a.amount} />
      </>
    );
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{a.title}</div>
        <div className="truncate text-[13px] text-muted">{detail}</div>
      </div>
      {done ? (
        <span className="flex items-center gap-1 text-sm font-semibold text-accent">
          <Check className="h-4 w-4" /> Fait
        </span>
      ) : (
        <Button variant="soft" onClick={apply}>
          Appliquer
        </Button>
      )}
    </div>
  );
}
