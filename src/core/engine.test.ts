import { describe, expect, it } from 'vitest';
import { parseQuickText } from './categorize';
import { emptyData } from './defaults';
import { accountBalances, computeMonth, envelopeFlows, getPlan, goalProgress } from './engine';
import { migrateV1 } from './migrate';
import type { AppData, Transaction } from './types';
import { compareVersions } from './util';

function tx(p: Partial<Transaction>): Transaction {
  return {
    id: Math.random().toString(36).slice(2),
    type: 'expense',
    amount: 10,
    date: '2026-03-10',
    desc: 'x',
    createdAt: '',
    updatedAt: '',
    ...p,
  };
}

function base(): AppData {
  const d = emptyData();
  d.envelopes = [
    { id: 'food', name: 'Courses', group: 'needs', icon: '🛒', rollover: false, order: 0 },
    { id: 'fun', name: 'Sorties', group: 'wants', icon: '☕', rollover: true, order: 1 },
    { id: 'save', name: 'Urgence', group: 'savings', icon: '🛟', rollover: true, order: 2 },
  ];
  d.months['2026-03'] = {
    income: 1000,
    strategy: 'balanced',
    ratios: { needs: 50, wants: 30, savings: 20 },
    allocations: { food: 400, fun: 200, save: 200 },
  };
  return d;
}

describe('plans', () => {
  it('inherits the latest earlier plan and gives empty plans before the first one', () => {
    const d = base();
    expect(getPlan(d, '2026-05').inherited).toBe(true);
    expect(getPlan(d, '2026-05').income).toBe(1000);
    expect(getPlan(d, '2026-01').income).toBe(0);
  });
});

describe('envelopes & rollover', () => {
  it('carries leftover only for rollover envelopes', () => {
    const d = base();
    d.transactions = [tx({ envelopeId: 'food', amount: 300 }), tx({ envelopeId: 'fun', amount: 150 })];
    const april = envelopeFlows(d, '2026-04');
    expect(april.get('food')!.carryIn).toBe(0);
    expect(april.get('fun')!.carryIn).toBe(50);
    expect(april.get('fun')!.available).toBe(250);
  });

  it('carries overspending as a negative amount', () => {
    const d = base();
    d.transactions = [tx({ envelopeId: 'fun', amount: 260 })];
    expect(envelopeFlows(d, '2026-04').get('fun')!.carryIn).toBe(-60);
  });

  it('treats income on an envelope as a refund', () => {
    const d = base();
    d.transactions = [tx({ envelopeId: 'food', amount: 100 }), tx({ type: 'income', envelopeId: 'food', amount: 30 })];
    expect(envelopeFlows(d, '2026-03').get('food')!.spent).toBe(70);
  });
});

describe('month summary', () => {
  it('uses max(planned, received) as the base income — no double count', () => {
    const d = base();
    d.transactions = [tx({ type: 'income', amount: 1000, desc: 'Salaire' }), tx({ type: 'income', amount: 150, desc: 'Prime' })];
    const m = computeMonth(d, '2026-03', '2026-03-15');
    expect(m.base).toBe(1150);
    expect(m.toAllocate).toBe(350);
  });

  it('separates consumption from savings and computes safe-to-spend', () => {
    const d = base();
    d.transactions = [tx({ envelopeId: 'food', amount: 200 }), tx({ envelopeId: 'save', amount: 200 })];
    const m = computeMonth(d, '2026-03', '2026-03-11');
    expect(m.consumption).toBe(200);
    expect(m.saved).toBe(200);
    // flexible = (400-200) + 200 = 400 over 21 days left (11..31)
    expect(m.daysLeft).toBe(21);
    expect(m.safeToday).toBe(Math.floor(400 / 21));
  });

  it('reserves unpaid bills from safe-to-spend', () => {
    const d = base();
    d.recurring = [{ id: 'r1', name: 'Internet', type: 'expense', amount: 100, dayOfMonth: 20, envelopeId: 'food', active: true, remind: true }];
    const m = computeMonth(d, '2026-03', '2026-03-11');
    expect(m.unpaidBills).toBe(100);
    expect(m.flexibleLeft).toBe(500);
    d.transactions = [tx({ envelopeId: 'food', amount: 100, recurringId: 'r1' })];
    const m2 = computeMonth({ ...d }, '2026-03', '2026-03-11');
    expect(m2.bills[0].status).toBe('paid');
    expect(m2.flexibleLeft).toBe(500);
  });

  it('auto-matches a manual payment to its bill and keeps bills out of the pace', () => {
    const d = base();
    d.recurring = [{ id: 'r1', name: 'Loyer', type: 'expense', amount: 300, dayOfMonth: 2, envelopeId: 'food', active: true, remind: true }];
    d.transactions = [tx({ envelopeId: 'food', amount: 300, date: '2026-03-02', desc: 'Loyer mars' })];
    const m = computeMonth(d, '2026-03', '2026-03-05');
    expect(m.bills[0].status).toBe('paid');
    expect(m.unpaidBills).toBe(0);
    expect(m.pace).toBe(0); // rent paid early does not count as fast spending
  });

  it('produces a health score', () => {
    const d = base();
    const m = computeMonth(d, '2026-03', '2026-03-11');
    expect(m.health!.score).toBeGreaterThan(50);
    expect(m.health!.score).toBeLessThanOrEqual(100);
  });
});

describe('accounts & goals', () => {
  it('derives balances from the ledger', () => {
    const d = base();
    d.accounts = [
      { id: 'a', name: 'A', kind: 'checking', icon: '', openingBalance: 100 },
      { id: 'b', name: 'B', kind: 'cash', icon: '', openingBalance: 0 },
    ];
    d.transactions = [
      tx({ accountId: 'a', amount: 30 }),
      tx({ type: 'income', accountId: 'a', amount: 50 }),
      tx({ type: 'transfer', accountId: 'a', toAccountId: 'b', amount: 40 }),
    ];
    const bal = accountBalances(d);
    expect(bal.get('a')).toBe(80);
    expect(bal.get('b')).toBe(40);
  });

  it('tracks goal progress and needed monthly amount', () => {
    const d = base();
    const goal = { id: 'g', name: 'Voyage', icon: '✈️', target: 1200, startAmount: 200, deadline: '2026-12-31', createdAt: '' };
    d.goals = [goal];
    d.transactions = [tx({ envelopeId: 'save', goalId: 'g', amount: 100, date: '2026-03-02' })];
    const p = goalProgress(d, goal, '2026-03-15');
    expect(p.saved).toBe(300);
    expect(p.monthsLeft).toBe(10);
    expect(p.neededMonthly).toBe(90);
  });
});

describe('quick text parser', () => {
  it('parses several entries with decimal commas and relative dates', () => {
    const d = base();
    const r = parseQuickText('courses 45,300 et café 3.5 hier', d, '2026-03-10');
    expect(r).toHaveLength(2);
    expect(r[0].amount).toBe(45.3);
    expect(r[0].envelopeId).toBe('food');
    expect(r[1].amount).toBe(3.5);
    expect(r[1].date).toBe('2026-03-09');
    expect(r[0].date).toBe('2026-03-10');
  });

  it('applies a leading date to every item', () => {
    const r = parseQuickText('hier : pain 0,6 et lait 1,4', base(), '2026-03-10');
    expect(r.map((x) => x.date)).toEqual(['2026-03-09', '2026-03-09']);
  });

  it('detects income', () => {
    const r = parseQuickText('+1200 salaire', base(), '2026-03-10');
    expect(r[0].type).toBe('income');
    expect(r[0].amount).toBe(1200);
  });
});

describe('v1 migration', () => {
  it('maps items, reports, transactions, wallets and fixed charges', () => {
    const v1 = {
      income: 1800,
      currency: 'TND',
      strategy: 'aggressive',
      customRatios: { needs: 50, wants: 30, savings: 20 },
      selectedPeriodMonth: '2026-09',
      items: [
        { id: 'i1', name: 'Loyer', budget: 500, category: 'needs', isFixedCharge: true, dueDateDay: 3 },
        { id: 'i2', name: 'Café', budget: 100, carriedOverBudget: 20, category: 'wants' },
      ],
      transactions: [{ id: 't1', desc: 'Café', date: '2026-09-02', time: '10:00', amount: 3, category: 'wants', itemId: 'i2' }],
      monthlyReports: [
        {
          id: 'r', periodMonth: '2026-08', allocatedBudget: 1700, strategy: 'balanced',
          itemsSnapshot: [{ id: 'old', name: 'Loyer', budget: 450, category: 'needs' }],
          transactionsSnapshot: [{ id: 't0', desc: 'Loyer', date: '01/08/2026', amount: 450, category: 'needs', itemId: 'old' }],
        },
      ],
      wallets: [{ id: 'w', name: 'Banque', type: 'checking', balance: 999 }],
      goals: [{ id: 'g', title: 'Voyage', category: 'travel', targetAmount: 1000, currentAmount: 100, targetDate: '2027-01-01' }],
    };
    const d = migrateV1(v1);
    expect(d.envelopes).toHaveLength(2);
    expect(d.months['2026-09'].ratios.savings).toBe(50);
    expect(Object.values(d.months['2026-09'].allocations)).toContain(120);
    expect(d.months['2026-08'].income).toBe(1700);
    expect(d.transactions).toHaveLength(2);
    expect(d.transactions.find((t) => t.id === 't0')!.date).toBe('2026-08-01');
    const loyer = d.envelopes.find((e) => e.name === 'Loyer')!;
    expect(d.transactions.find((t) => t.id === 't0')!.envelopeId).toBe(loyer.id);
    expect(d.accounts[0].openingBalance).toBe(999);
    expect(d.recurring[0].dayOfMonth).toBe(3);
    expect(d.goals[0].startAmount).toBe(100);
  });
});

describe('versions', () => {
  it('compares semver', () => {
    expect(compareVersions('v2.1.0', '2.0.9')).toBe(1);
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0);
    expect(compareVersions('1.9.9', '2.0.0')).toBe(-1);
  });
});
