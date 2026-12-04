import { describe, expect, it } from 'vitest';
import { canBecomeLoan, loanMovesInMonth, totalOutstanding } from './loans';
import type { Loan } from './types';

const loan = (p: Partial<Loan>): Loan => ({
  id: 'l1',
  person: 'Kaynan',
  amountCents: 5_000,
  date: '2026-12-02',
  paymentMethod: 'PIX',
  note: null,
  repaidCents: 0,
  writtenOffCents: 0,
  outstandingCents: 5_000,
  status: 'open',
  repayments: [],
  writeOffTransaction: null,
  ...p,
});

describe('loans (cliente)', () => {
  it('movimentos do mês: saída e devoluções, cada um no seu mês', () => {
    const l = loan({ repayments: [{ id: 'r1', amountCents: 2_000, date: '2026-12-10' }, { id: 'r2', amountCents: 1_000, date: '2027-01-03' }] });
    expect(loanMovesInMonth([l], '2026-12').map((m) => [m.kind, m.amountCents])).toEqual([
      ['lent', 5_000],
      ['repaid', 2_000],
    ]);
    expect(loanMovesInMonth([l], '2027-01').map((m) => m.kind)).toEqual(['repaid']);
  });

  it('saída de empréstimo baixado avisa quando virou despesa (não parece saída dupla)', () => {
    const l = loan({ status: 'written_off', writeOffTransaction: { id: 't', amountCents: 5_000, date: '2026-12-20', categoryId: 'c' } });
    expect(loanMovesInMonth([l], '2026-12')[0]!.writtenOffOn).toBe('2026-12-20');
  });

  it('total a receber soma só os abertos', () => {
    expect(totalOutstanding([loan({}), loan({ id: 'l2', status: 'repaid', outstandingCents: 0 }), loan({ id: 'l3', outstandingCents: 1_500 })])).toBe(6_500);
  });

  it('vira empréstimo: só despesa da conta, sem parcelas, que não seja baixa', () => {
    const base = { kind: 'EXPENSE' as const, cardId: null, installmentGroup: null };
    expect(canBecomeLoan(base, [])).toBe(true);
    expect(canBecomeLoan({ ...base, kind: 'INCOME' }, [])).toBe(false);
    expect(canBecomeLoan({ ...base, cardId: 'c' }, [])).toBe(false);
    expect(canBecomeLoan({ ...base, installmentGroup: 'g' }, [])).toBe(false);
    const wo = loan({ writeOffTransaction: { id: 't9', amountCents: 1, date: '2026-12-05', categoryId: 'x' } });
    expect(canBecomeLoan(base, [wo], 't9')).toBe(false);
  });
});
