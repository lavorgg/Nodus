import { describe, expect, it } from 'vitest';
import { parseAmount } from './money';
import { buildMemoryIndex, parseEntry, resolveCard, resolveCategory, suggestCards, suggestCategories } from './quick-entry';
import type { Category } from './types';

const TODAY = '2026-10-06'; // terça-feira

const cat = (id: string, name: string, kind: 'INCOME' | 'EXPENSE'): Category => ({
  id,
  name,
  kind,
  color: '#000000',
  budgetCents: null,
  position: 0,
  transactionCount: 0,
});

const CATS: Category[] = [
  cat('mer', 'Mercado', 'EXPENSE'),
  cat('tra', 'Transporte', 'EXPENSE'),
  cat('sau', 'Saúde', 'EXPENSE'),
  cat('res', 'Restaurantes', 'EXPENSE'),
  cat('out', 'Outros', 'EXPENSE'),
  cat('sal', 'Salário', 'INCOME'),
  cat('outi', 'Outros', 'INCOME'),
];

describe('parseAmount', () => {
  it.each([
    ['42', 4200],
    ['42,9', 4290],
    ['42,90', 4290],
    ['1.234,56', 123456],
    ['1.234', 123400],
    ['12.5', 1250],
    ['0,99', 99],
    ['R$42,90', 4290],
    ['1,5k', 150000],
  ])('%s → %i centavos', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it.each(['abc', '0', '1,2,3', '1.2345', '', '12.345.6'])('rejeita "%s"', (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});

describe('parseEntry', () => {
  it('valor + descrição + data relativa', () => {
    const p = parseEntry('42,90 mercado ontem', TODAY);
    expect(p).toMatchObject({ amountCents: 4290, date: '2026-10-05', description: 'Mercado', explicitKind: null });
  });

  it('sinal de + marca receita; "dia 5" não vira valor', () => {
    const p = parseEntry('+7250 salário dia 5', TODAY);
    expect(p.amountCents).toBe(725000);
    expect(p.explicitKind).toBe('INCOME');
    expect(p.date).toBe('2026-10-05');
    expect(p.description).toBe('Salário');
  });

  it('"dia 28" no começo do mês é do mês passado', () => {
    expect(parseEntry('50 conta dia 28', TODAY).date).toBe('2026-09-28');
  });

  it('dia da semana = o mais recente, incluindo hoje', () => {
    expect(parseEntry('30 almoço ter', TODAY).date).toBe(TODAY);
    expect(parseEntry('30 almoço sexta', TODAY).date).toBe('2026-10-02');
    expect(parseEntry('30 almoço sábado', TODAY).date).toBe('2026-10-03');
  });

  it('datas com barra e ano curto', () => {
    expect(parseEntry('80 farmácia 12/09', TODAY).date).toBe('2026-09-12');
    expect(parseEntry('80 farmácia 12/09/25', TODAY).date).toBe('2025-09-12');
    // data impossível não é data: vira descrição
    expect(parseEntry('80 farmácia 31/02', TODAY).dateExplicit).toBe(false);
  });

  it('prefere o número "forte" quando há outros números na frase', () => {
    const p = parseEntry('pizza 2 sabores 59,90', TODAY);
    expect(p.amountCents).toBe(5990);
    expect(p.description).toBe('Pizza 2 sabores');
  });

  it('"R$ 42" e "- 10" separados por espaço', () => {
    expect(parseEntry('R$ 42 pão', TODAY).amountCents).toBe(4200);
    const neg = parseEntry('- 10 estorno', TODAY);
    expect(neg.amountCents).toBe(1000);
    expect(neg.explicitKind).toBe('EXPENSE');
  });

  it('#tag sai da descrição', () => {
    const p = parseEntry('35 #restaurantes almoço com o time', TODAY);
    expect(p.tag).toBe('restaurantes');
    expect(p.description).toBe('Almoço com o time');
  });

  it('sem valor', () => {
    expect(parseEntry('mercado', TODAY).amountCents).toBeNull();
  });
});

describe('resolveCategory', () => {
  const memory = buildMemoryIndex([
    { description: 'Uber', categoryId: 'tra' },
    { description: 'Uber aeroporto', categoryId: 'tra' },
    { description: 'Pão de açúcar', categoryId: 'mer' },
  ]);
  const resolve = (text: string) => resolveCategory(parseEntry(text, TODAY), CATS, memory);

  it('#tag tem prioridade, com prefixo e sem acento', () => {
    expect(resolve('20 uber #sau')).toMatchObject({ category: { id: 'sau' }, source: 'tag' });
  });

  it('histórico: descrição exata e primeira palavra', () => {
    expect(resolve('23 uber')).toMatchObject({ category: { id: 'tra' }, source: 'memory' });
    expect(resolve('48 uber rodoviária')).toMatchObject({ category: { id: 'tra' }, source: 'memory' });
  });

  it('nome de categoria na frase define o TIPO quando não há sinal', () => {
    expect(resolve('7250 salário')).toMatchObject({ category: { id: 'sal' }, kind: 'INCOME', source: 'name' });
    expect(resolve('120 mercado do mês')).toMatchObject({ category: { id: 'mer' }, kind: 'EXPENSE' });
  });

  it('sinal explícito vence a categoria de outro tipo', () => {
    const r = resolve('-50 salário adiantado devolvido');
    expect(r.kind).toBe('EXPENSE');
    expect(r.category?.kind).toBe('EXPENSE');
  });

  it('sem pista: "Outros" do tipo', () => {
    expect(resolve('15 coisa aleatória')).toMatchObject({ category: { id: 'out' }, source: 'fallback' });
    expect(resolve('+15 coisa aleatória')).toMatchObject({ category: { id: 'outi' }, kind: 'INCOME' });
  });

  it('tag inexistente não chuta categoria', () => {
    expect(resolve('10 #xyz')).toMatchObject({ category: null, source: 'none' });
  });

  it('sugestões ordenam por qualidade do match', () => {
    expect(suggestCategories(CATS, 're').map((c) => c.id)).toEqual(['res']);
    expect(suggestCategories(CATS, 'out').map((c) => c.id)).toEqual(['out', 'outi']);
  });
});

describe('cartão e parcelas', () => {
  const card = (id: string, name: string) => ({
    id,
    name,
    color: '#000000',
    closingDay: 28,
    dueDay: 5,
    limitCents: null,
    transactionCount: 0,
    owedCents: 0,
    futureCents: 0,
    availableLimitCents: null,
    statements: [],
  });
  const CARDS = [card('nu', 'Nubank'), card('it', 'Inter'), card('xp', 'XP Visa')];

  it('@cartão e Nx saem da descrição; o valor é o total', () => {
    const p = parseEntry('3000 notebook 10x @nub', TODAY);
    expect(p).toMatchObject({ amountCents: 300000, installments: 10, cardTag: 'nub', description: 'Notebook' });
    expect(resolveCard(p, CARDS)).toEqual({ card: CARDS[0], unknown: false });
  });

  it('"em 10x" também; "1x" é à vista', () => {
    expect(parseEntry('1200 tv em 6x @inter', TODAY)).toMatchObject({ installments: 6, description: 'Tv' });
    expect(parseEntry('50 livro 1x @inter', TODAY)).toMatchObject({ installments: null, description: 'Livro' });
  });

  it('"10x" não vira valor nem o valor vira parcela', () => {
    const p = parseEntry('2x pizza 89,90', TODAY);
    expect(p.amountCents).toBe(8990);
    expect(p.installments).toBe(2);
  });

  it('sem @ = conta; @ desconhecido é sinalizado (não chuta outro cartão)', () => {
    expect(resolveCard(parseEntry('42 mercado', TODAY), CARDS)).toEqual({ card: null, unknown: false });
    expect(resolveCard(parseEntry('42 mercado @itau', TODAY), CARDS)).toEqual({ card: null, unknown: true });
  });

  it('nome com espaço casa pela primeira palavra', () => {
    expect(suggestCards(CARDS, 'xp').map((c) => c.id)).toEqual(['xp']);
    expect(suggestCards(CARDS, 'visa').map((c) => c.id)).toEqual(['xp']);
  });
});
