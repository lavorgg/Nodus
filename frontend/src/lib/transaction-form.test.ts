import { describe, expect, it } from 'vitest';
import { changesFrom, emptyDraft, installmentPlan, methodLabel, validateDraft, type Draft } from './transaction-form';
import type { Card, Category, Transaction } from './types';

const cat = (id: string, name: string, kind: 'INCOME' | 'EXPENSE'): Category => ({
  id,
  name,
  kind,
  color: '#2B67B8',
  budgetCents: null,
  position: 0,
  transactionCount: 0,
});
const categories = [cat('c-mer', 'Mercado', 'EXPENSE'), cat('c-sal', 'Salário', 'INCOME')];
const nubank: Card = {
  id: 'k-nu',
  name: 'Nubank',
  color: '#6D50C2',
  closingDay: 28,
  dueDay: 5,
  limitCents: null,
  transactionCount: 0,
  owedCents: 0,
  futureCents: 0,
  availableLimitCents: null,
  statements: [],
};
const cards = [nubank];
const draft = (over: Partial<Draft>): Draft => ({ ...emptyDraft('2026-11-10'), categoryId: 'c-mer', amount: '42,90', ...over });

describe('validateDraft', () => {
  it('lançamento simples da conta, com forma e observação aparada', () => {
    const r = validateDraft(draft({ paymentMethod: 'PIX', note: '  feira  ' }), categories, cards);
    expect(r).toEqual({
      ok: true,
      entry: {
        description: 'Mercado', // vazia → nome da categoria
        amountCents: 4290,
        date: '2026-11-10',
        categoryId: 'c-mer',
        kind: 'EXPENSE',
        cardId: null,
        installments: null,
        paymentMethod: 'PIX',
        note: 'feira',
      },
    });
  });

  it('o tipo vem da categoria, não do botão', () => {
    const r = validateDraft(draft({ kind: 'EXPENSE', categoryId: 'c-sal', amount: '7.250' }), categories, cards);
    expect(r.ok && r.entry.kind).toBe('INCOME');
  });

  it('no cartão a forma é descartada', () => {
    const r = validateDraft(draft({ cardId: 'k-nu', paymentMethod: 'BOLETO' }), categories, cards);
    expect(r.ok && r.entry).toMatchObject({ cardId: 'k-nu', paymentMethod: null });
  });

  it('só espaços na observação = sem observação; acima de 500 é erro', () => {
    const blank = validateDraft(draft({ note: '   ' }), categories, cards);
    expect(blank.ok && blank.entry.note).toBeNull();
    expect(validateDraft(draft({ note: 'x'.repeat(500) }), categories, cards).ok).toBe(true);
    expect(validateDraft(draft({ note: 'x'.repeat(501) }), categories, cards)).toMatchObject({ ok: false, field: 'note' });
  });

  it('erros apontam o campo', () => {
    expect(validateDraft(draft({ amount: '' }), categories, cards)).toMatchObject({ ok: false, field: 'amount' });
    expect(validateDraft(draft({ amount: '0' }), categories, cards)).toMatchObject({ ok: false, field: 'amount' });
    expect(validateDraft(draft({ date: '2026-02-30' }), categories, cards)).toMatchObject({ ok: false, field: 'date' });
    expect(validateDraft(draft({ categoryId: '' }), categories, cards)).toMatchObject({ ok: false, field: 'categoryId' });
    expect(validateDraft(draft({ cardId: 'sumiu' }), categories, cards)).toMatchObject({ ok: false, field: 'cardId' });
    expect(validateDraft(draft({ description: 'x'.repeat(121) }), categories, cards)).toMatchObject({ ok: false, field: 'description' });
    expect(validateDraft(draft({}), categories, cards, { requireDescription: true })).toMatchObject({ ok: false, field: 'description' });
  });

  it('parcelas: só cartão, só despesa, até 48, valor ≥ nº de parcelas', () => {
    expect(validateDraft(draft({ installments: 3 }), categories, cards)).toMatchObject({ ok: false, field: 'installments' });
    expect(validateDraft(draft({ installments: 3, cardId: 'k-nu', categoryId: 'c-sal' }), categories, cards)).toMatchObject({
      ok: false,
      field: 'installments',
    });
    expect(validateDraft(draft({ installments: 49, cardId: 'k-nu' }), categories, cards)).toMatchObject({ ok: false, field: 'installments' });
    expect(validateDraft(draft({ installments: 3, cardId: 'k-nu', amount: '0,02' }), categories, cards)).toMatchObject({ ok: false, field: 'amount' });
    const ok = validateDraft(draft({ installments: 3, cardId: 'k-nu', amount: '100' }), categories, cards);
    expect(ok.ok && ok.entry.installments).toBe(3);
    // À vista (1) não manda parcelas.
    const single = validateDraft(draft({ installments: 1, cardId: 'k-nu' }), categories, cards);
    expect(single.ok && single.entry.installments).toBeNull();
  });
});

describe('installmentPlan', () => {
  it('soma exatamente o total e mostra a 1ª e a última fatura', () => {
    const plan = installmentPlan(10_000, 3, '2026-11-10', nubank);
    expect(plan.parcels).toEqual([3334, 3333, 3333]);
    expect(plan.firstStatement).toBe('2026-12'); // antes do fechamento de 28/11
    expect(plan.lastStatement).toBe('2027-02');
  });
});

describe('changesFrom', () => {
  const tx: Transaction = {
    id: 't1',
    description: 'Mercado',
    amountCents: 4290,
    date: '2026-11-10',
    categoryId: 'c-mer',
    kind: 'EXPENSE',
    cardId: null,
    statement: null,
    installmentGroup: null,
    installmentIndex: null,
    installmentCount: null,
    paymentMethod: 'PIX',
    note: null,
    createdAt: '2026-11-10T12:00:00Z',
  };
  const entryOf = (d: Partial<Draft>) => {
    const r = validateDraft(
      draft({ description: 'Mercado', paymentMethod: 'PIX', ...d }),
      categories,
      cards,
    );
    if (!r.ok) throw new Error(r.error);
    return r.entry;
  };

  it('nada mudou → patch vazio', () => {
    expect(changesFrom(tx, entryOf({}))).toEqual({});
  });

  it('adicionar observação depois de lançado manda só a observação', () => {
    expect(changesFrom(tx, entryOf({ note: 'paguei metade' }))).toEqual({ note: 'paguei metade' });
  });

  it('apagar a observação manda null', () => {
    expect(changesFrom({ ...tx, note: 'antiga' }, entryOf({ note: '' }))).toEqual({ note: null });
  });

  it('ir para o cartão manda o cartão e limpa a forma', () => {
    expect(changesFrom(tx, entryOf({ cardId: 'k-nu' }))).toEqual({ cardId: 'k-nu', paymentMethod: null });
  });

  it('parcela: nunca manda troca de cartão; a forma continua null', () => {
    const parcel = { ...tx, cardId: 'k-nu', paymentMethod: null, installmentGroup: 'g', installmentIndex: 2, installmentCount: 3 };
    expect(changesFrom(parcel, entryOf({ cardId: 'k-nu', paymentMethod: '', note: 'nota' }))).toEqual({ note: 'nota' });
  });
});

describe('methodLabel', () => {
  it('forma só aparece fora do cartão', () => {
    expect(methodLabel({ cardId: null, paymentMethod: 'BOLETO' })).toBe('Boleto');
    expect(methodLabel({ cardId: null, paymentMethod: null })).toBeNull();
    expect(methodLabel({ cardId: 'k', paymentMethod: 'PIX' })).toBeNull();
  });
});
