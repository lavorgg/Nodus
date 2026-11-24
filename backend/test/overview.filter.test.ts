import { describe, expect, it } from 'vitest';
import {
  computeFiltered,
  matchesPaidWith,
  paidWithBreakdown,
  resolveFilter,
  type FilterCardIn,
  type FilterCategoryIn,
  type FilterTransactionIn,
} from '../src/modules/overview/overview.filter';

const cats: FilterCategoryIn[] = [
  { id: 'sal', name: 'Salário', color: '#1D6B4F', kind: 'INCOME', budgetCents: null },
  { id: 'mer', name: 'Mercado', color: '#4C8A1C', kind: 'EXPENSE', budgetCents: 80_000 },
  { id: 'res', name: 'Restaurantes', color: '#B8700A', kind: 'EXPENSE', budgetCents: 40_000 },
  { id: 'mor', name: 'Moradia', color: '#2B67B8', kind: 'EXPENSE', budgetCents: null },
];
const cards: FilterCardIn[] = [
  { id: 'nu', name: 'Nubank', color: '#6D50C2' },
  { id: 'it', name: 'Inter', color: '#B8700A' },
];

let seq = 0;
const tx = (date: string, categoryId: string, amountCents: number, pay: { cardId?: string; paymentMethod?: string } = {}): FilterTransactionIn => ({
  id: `t${(seq += 1)}`,
  description: categoryId,
  amountCents,
  date,
  categoryId,
  cardId: pay.cardId ?? null,
  paymentMethod: pay.paymentMethod ?? null,
});

const base = { month: '2026-10', today: '2026-10-20', categories: cats, cards, firstMethodDate: '2025-01-01' };

describe('matchesPaidWith', () => {
  const card = { cardId: 'nu', paymentMethod: null };
  const pix = { cardId: null, paymentMethod: 'PIX' };
  const none = { cardId: null, paymentMethod: null };
  it('cada opção de "pago com"', () => {
    expect([card, pix, none].map((t) => matchesPaidWith(t, 'cards'))).toEqual([true, false, false]);
    expect([card, pix, none].map((t) => matchesPaidWith(t, 'account'))).toEqual([false, true, true]);
    expect([card, pix, none].map((t) => matchesPaidWith(t, 'card:nu'))).toEqual([true, false, false]);
    expect([card, pix, none].map((t) => matchesPaidWith(t, 'card:it'))).toEqual([false, false, false]);
    expect([card, pix, none].map((t) => matchesPaidWith(t, 'method:PIX'))).toEqual([false, true, false]);
    expect([card, pix, none].map((t) => matchesPaidWith(t, 'method:none'))).toEqual([false, false, true]);
    expect([card, pix, none].map((t) => matchesPaidWith(t, null))).toEqual([true, true, true]);
  });
});

describe('resolveFilter', () => {
  it('mantém só categorias de DESPESA da pessoa, sem repetir, na ordem, até 6', () => {
    const f = resolveFilter({ categoryIds: ['res', 'sal', 'de-outra-conta', 'res', 'mer'] }, cats, cards);
    expect(f).toEqual({ categoryIds: ['res', 'mer'], paidWith: null });
  });
  it('cartão de outra conta e token inválido são ignorados; nada sobrando = sem filtro', () => {
    expect(resolveFilter({ paidWith: 'card:de-outro' }, cats, cards)).toBeNull();
    expect(resolveFilter({ paidWith: 'method:BITCOIN' }, cats, cards)).toBeNull();
    expect(resolveFilter({ categoryIds: ['sal'] }, cats, cards)).toBeNull();
    expect(resolveFilter({ paidWith: 'card:nu' }, cats, cards)).toEqual({ categoryIds: [], paidWith: 'card:nu' });
  });
});

describe('computeFiltered', () => {
  it('várias categorias ficam lado a lado: cada uma com seus números, sem soma', () => {
    const f = computeFiltered({
      ...base,
      filter: { categoryIds: ['mer', 'res'], paidWith: null },
      transactions: [
        tx('2026-10-02', 'mer', 30_000, { paymentMethod: 'PIX' }),
        tx('2026-10-05', 'mer', 20_000, { cardId: 'nu' }),
        tx('2026-10-06', 'res', 9_000, { cardId: 'nu' }),
        tx('2026-10-07', 'mor', 200_000), // fora do filtro
        tx('2026-10-05', 'sal', 500_000), // receita nunca entra
        tx('2026-09-03', 'mer', 25_000),
        tx('2026-10-25', 'mer', 7_000), // depois de hoje: programado
      ],
    });
    expect(f.groups.map((g) => [g.key, g.name, g.totalCents, g.scheduledCents, g.count])).toEqual([
      ['mer', 'Mercado', 50_000, 7_000, 2],
      ['res', 'Restaurantes', 9_000, 0, 1],
    ]);
    // Sem nenhum número somando as duas.
    expect(JSON.stringify(f)).not.toContain('59000');
    // Orçamento só aparece com filtro SÓ por categoria.
    expect(f.groups.map((g) => g.budgetCents)).toEqual([80_000, 40_000]);
    expect(f.groups[0]!.previousToDateCents).toBe(25_000);
    // Calendário só com um grupo.
    expect(f.heatmap).toBeNull();
    // Quebra por meio de pagamento, cada categoria no seu valor.
    expect(f.breakdown.by).toBe('paidWith');
    expect(f.breakdown.rows.map((r) => [r.label, r.values])).toEqual([
      ['Pix', { mer: 30_000, res: 0 }],
      ['Nubank', { mer: 20_000, res: 9_000 }],
    ]);
    // 12 meses por categoria.
    expect(f.months.at(-1)).toEqual({ month: '2026-10', values: { mer: 50_000, res: 9_000 } });
    expect(f.months.at(-2)).toEqual({ month: '2026-09', values: { mer: 25_000, res: 0 } });
    // Ritmo acumulado por categoria até hoje; nada depois de hoje.
    expect(f.groups[0]!.pace.current[4]).toBe(50_000);
    expect(f.groups[0]!.pace.current[20]).toBeNull();
  });

  it('com "pago com", orçamento some (é da categoria inteira, não do cartão)', () => {
    const f = computeFiltered({ ...base, filter: { categoryIds: ['mer'], paidWith: 'card:nu' }, transactions: [tx('2026-10-05', 'mer', 20_000, { cardId: 'nu' })] });
    expect(f.groups[0]!.budgetCents).toBeNull();
    expect(f.filter.paidWithLabel).toBe('Nubank');
  });

  it('só "pago com": um grupo com tudo pago assim, quebra por categoria e calendário', () => {
    const f = computeFiltered({
      ...base,
      filter: { categoryIds: [], paidWith: 'card:nu' },
      transactions: [
        tx('2026-10-05', 'mer', 20_000, { cardId: 'nu' }),
        tx('2026-10-06', 'res', 9_000, { cardId: 'nu' }),
        tx('2026-10-07', 'res', 4_000, { cardId: 'it' }),
        tx('2026-10-08', 'mer', 3_000, { paymentMethod: 'PIX' }),
        // Estorno no cartão é receita: fora.
        tx('2026-10-09', 'sal', 1_000, { cardId: 'nu' }),
      ],
    });
    expect(f.groups).toHaveLength(1);
    expect(f.groups[0]).toMatchObject({ key: 'all', name: 'Nubank', totalCents: 29_000, budgetCents: null });
    expect(f.breakdown.by).toBe('category');
    expect(f.breakdown.rows.map((r) => [r.label, r.values.all])).toEqual([
      ['Mercado', 20_000],
      ['Restaurantes', 9_000],
    ]);
    expect(f.heatmap?.days).toEqual({ '2026-10-05': 20_000, '2026-10-06': 9_000 });
    expect(f.top.map((t) => [t.description, t.paidWith])).toEqual([
      ['mer', 'Nubank'],
      ['res', 'Nubank'],
    ]);
  });

  it('cartão filtra pela data da compra, não pela fatura', () => {
    // Compra em 30/09 no cartão que fecha dia 28 cai na fatura de novembro, mas é gasto de setembro.
    const f = computeFiltered({
      ...base,
      filter: { categoryIds: [], paidWith: 'cards' },
      transactions: [tx('2026-09-30', 'mer', 10_000, { cardId: 'nu' }), tx('2026-10-01', 'mer', 5_000, { cardId: 'it' })],
    });
    expect(f.groups[0]!.totalCents).toBe(5_000);
    expect(f.groups[0]!.previousCents).toBe(10_000);
  });

  it('filtro por forma: antes da 1ª forma registrada é "sem dado", não zero', () => {
    const f = computeFiltered({
      ...base,
      firstMethodDate: '2026-10-15',
      filter: { categoryIds: [], paidWith: 'method:PIX' },
      transactions: [
        tx('2026-09-10', 'mer', 30_000), // antes da v4.1: sem forma
        tx('2026-10-16', 'mer', 4_000, { paymentMethod: 'PIX' }),
      ],
    });
    const g = f.groups[0]!;
    expect(f.dataFrom).toBe('2026-10-15');
    expect(g.totalCents).toBe(4_000);
    expect(g.previousToDateCents).toBeNull();
    expect(g.previousCents).toBeNull();
    expect(g.pace.previous.every((v) => v === null)).toBe(true);
    expect(g.projection?.lowConfidence).toBe(true);
    expect(f.months.at(-1)!.values.all).toBe(4_000);
    expect(f.months.at(-2)!.values.all).toBeNull();
    expect(f.heatmap?.start).toBe('2026-10-15');
    // Média por dia da semana só conta os dias desde a 1ª forma (15 a 20/10).
    const fri = f.weekdays.find((w) => w.weekday === 5)!; // 16/10/2026 é sexta
    expect(fri.values.all).toBe(4_000);
  });

  it('"forma não informada" e cartões não têm essa limitação', () => {
    const f = computeFiltered({
      ...base,
      firstMethodDate: '2026-10-15',
      filter: { categoryIds: [], paidWith: 'method:none' },
      transactions: [tx('2026-09-10', 'mer', 30_000)],
    });
    expect(f.dataFrom).toBeNull();
    expect(f.groups[0]!.previousCents).toBe(30_000);
  });

  it('forma nunca registrada: tudo antes do mês fica sem dado', () => {
    const f = computeFiltered({ ...base, firstMethodDate: null, filter: { categoryIds: [], paidWith: 'method:BOLETO' }, transactions: [] });
    expect(f.groups[0]!.previousCents).toBeNull();
    expect(f.months.every((m) => m.values.all === null)).toBe(true);
  });
});

describe('paidWithBreakdown', () => {
  it('despesas do mês até hoje por cartão e forma, com participação', () => {
    const rows = paidWithBreakdown({
      ...base,
      transactions: [
        tx('2026-10-02', 'mer', 30_000, { paymentMethod: 'PIX' }),
        tx('2026-10-05', 'mer', 50_000, { cardId: 'nu' }),
        tx('2026-10-06', 'res', 20_000),
        tx('2026-10-05', 'sal', 500_000, { paymentMethod: 'TRANSFERENCIA' }),
        tx('2026-10-25', 'mer', 99_000, { cardId: 'it' }), // depois de hoje
        tx('2026-09-25', 'mer', 99_000, { cardId: 'it' }), // outro mês
      ],
    });
    expect(rows.map((r) => [r.label, r.color, r.totalCents, r.share])).toEqual([
      ['Nubank', '#6D50C2', 50_000, 0.5],
      ['Pix', '#4A5A60', 30_000, 0.3],
      ['Conta, forma não informada', '#4A5A60', 20_000, 0.2],
    ]);
  });
});
