import { describe, expect, it } from 'vitest';
import {
  addMonthsToDate,
  closingDate,
  dueDate,
  splitInstallments,
  statementFor,
  statementStatus,
} from '../src/lib/statements';

/** Casos compartilhados com frontend/src/lib/statements.test.ts — mantenha os dois iguais. */
const NUBANK = { closingDay: 28, dueDay: 5 }; // fecha num mês, vence no seguinte
const INTER = { closingDay: 3, dueDay: 10 }; // fecha e vence no mesmo mês
const DIA31 = { closingDay: 31, dueDay: 8 };

describe('fechamento e vencimento', () => {
  it('fechamento depois do vencimento no calendário = mês anterior', () => {
    expect(closingDate(NUBANK, '2026-11')).toBe('2026-10-28');
    expect(dueDate(NUBANK, '2026-11')).toBe('2026-11-05');
  });

  it('fechamento antes do vencimento = mesmo mês', () => {
    expect(closingDate(INTER, '2026-10')).toBe('2026-10-03');
    expect(dueDate(INTER, '2026-10')).toBe('2026-10-10');
  });

  it('dia 31 em fevereiro vira o último dia', () => {
    expect(closingDate(DIA31, '2027-03')).toBe('2027-02-28');
    expect(closingDate(DIA31, '2028-03')).toBe('2028-02-29');
  });
});

describe('statementFor: em qual fatura cai a compra', () => {
  it.each([
    // [compra, cartão, fatura]
    ['2026-10-27', NUBANK, '2026-11'], // véspera do fechamento
    ['2026-10-28', NUBANK, '2026-12'], // NO dia do fechamento → próxima
    ['2026-10-31', NUBANK, '2026-12'],
    ['2026-11-01', NUBANK, '2026-12'],
    ['2026-12-28', NUBANK, '2027-02'], // vira o ano
    ['2026-10-02', INTER, '2026-10'],
    ['2026-10-03', INTER, '2026-11'],
    ['2026-10-20', INTER, '2026-11'],
    ['2027-02-27', DIA31, '2027-03'],
    ['2027-02-28', DIA31, '2027-04'], // fechamento "31" em fev = dia 28
  ] as const)('%s → %s', (date, card, expected) => {
    expect(statementFor(date, card)).toBe(expected);
  });
});

describe('parcelas', () => {
  it('somam exatamente o total; diferença na 1ª', () => {
    expect(splitInstallments(10_000, 3)).toEqual([3_334, 3_333, 3_333]);
    expect(splitInstallments(300_000, 10).every((v) => v === 30_000)).toBe(true);
    for (const [t, n] of [[999, 7], [1, 1], [123_457, 12]] as const) {
      expect(splitInstallments(t, n).reduce((a, b) => a + b, 0)).toBe(t);
    }
  });

  it('datas mensais respeitam fim de mês', () => {
    expect(addMonthsToDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsToDate('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonthsToDate('2026-11-15', 3)).toBe('2027-02-15');
  });
});

describe('situação da fatura', () => {
  const today = '2026-10-07';
  it.each([
    ['2026-12', 0, 'future'],
    ['2026-11', 50_000, 'open'],
    ['2026-10', 0, 'paid'],
    ['2026-10', 50_000, 'overdue'], // venceu dia 5
  ] as const)('Nubank %s (resta %i) → %s', (statement, remaining, expected) => {
    expect(statementStatus(NUBANK, statement, today, remaining)).toBe(expected);
  });

  it('fechada e ainda no prazo', () => {
    expect(statementStatus(INTER, '2026-10', today, 10_000)).toBe('closed'); // fechou 3, vence 10
  });
});
