import { useUi } from '../state/store';
import { AssistantSheet } from './Assistant';
import { EnvelopeDetailSheet, EnvelopeSheet, MonthsSheet, MoveSheet, PlanSheet } from './BudgetSheets';
import { AccountSheet, ContributeSheet, GoalSheet, RecurringSheet } from './MoneySheets';
import { SettingsSheet } from './Settings';
import { QuickConfirmSheet, ReceiptSheet, TxSheet } from './TxSheet';
import { UpdateSheet } from './UpdateSheet';

/** Renders only the top-most sheet; the stack lets "back" return to the previous one. */
export function SheetHost() {
  const { sheets } = useUi();
  const top = sheets[sheets.length - 1];
  if (!top) return null;
  const key = `${sheets.length}-${top.kind}`;
  switch (top.kind) {
    case 'tx':
      return <TxSheet key={key} txId={top.txId} preset={top.preset} mode={top.mode} />;
    case 'quick':
      return <QuickConfirmSheet key={key} />;
    case 'receipt':
      return <ReceiptSheet key={key} />;
    case 'envelope':
      return <EnvelopeSheet key={key} envelopeId={top.envelopeId} group={top.group} />;
    case 'envelope-detail':
      return <EnvelopeDetailSheet key={key} envelopeId={top.envelopeId} />;
    case 'move':
      return <MoveSheet key={key} toEnvelopeId={top.toEnvelopeId} fromEnvelopeId={top.fromEnvelopeId} amount={top.amount} />;
    case 'plan':
      return <PlanSheet key={key} />;
    case 'months':
      return <MonthsSheet key={key} />;
    case 'account':
      return <AccountSheet key={key} accountId={top.accountId} />;
    case 'goal':
      return <GoalSheet key={key} goalId={top.goalId} />;
    case 'contribute':
      return <ContributeSheet key={key} goalId={top.goalId} />;
    case 'recurring':
      return <RecurringSheet key={key} recurringId={top.recurringId} preset={top.preset} />;
    case 'settings':
      return <SettingsSheet key={key} page={top.page} />;
    case 'assistant':
      return <AssistantSheet key={key} prompt={top.prompt} />;
    case 'update':
      return <UpdateSheet key={key} />;
    default:
      return null;
  }
}
