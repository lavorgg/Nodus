/**
 * Filtros de despesas do Painel e da Fita (v4.2), sem React.
 *
 *  - Só despesas. Receitas e pagamentos de fatura não aparecem filtrados.
 *  - Várias categorias ficam LADO A LADO (nunca somadas): cada uma é um grupo.
 *  - "Pago com" é uma escolha só: um cartão, uma forma, todos os cartões ou
 *    toda a conta.
 *  - As mesmas regras rodam na API (overview.filter.ts) para o Painel; a Fita
 *    filtra aqui, com os lançamentos do mês que já estão na tela.
 */
import { PALETTE } from './palette';
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS } from './transaction-form';
import type { Card, Category, PaidWith, Transaction } from './types';

export const MAX_FILTER_CATEGORIES = 6;

export interface Filter {
  categoryIds: string[];
  paidWith: PaidWith | null;
}

export const EMPTY_FILTER: Filter = { categoryIds: [], paidWith: null };

export const isFilterActive = (f: Filter) => f.categoryIds.length > 0 || f.paidWith !== null;

const PAID_WITH_RE = new RegExp(`^(cards|account|card:[A-Za-z0-9-]{1,64}|method:(${PAYMENT_METHODS.join('|')}|none))$`);

export const isPaidWith = (v: unknown): v is PaidWith => typeof v === 'string' && PAID_WITH_RE.test(v);

/** Chave de "pago com" de um lançamento: o cartão, a forma, ou "forma não informada". */
export function paidWithKey(t: Pick<Transaction, 'cardId' | 'paymentMethod'>): string {
  if (t.cardId) return `card:${t.cardId}`;
  return t.paymentMethod ? `method:${t.paymentMethod}` : 'method:none';
}

export function matchesPaidWith(t: Pick<Transaction, 'cardId' | 'paymentMethod'>, pw: PaidWith | null): boolean {
  if (!pw) return true;
  if (pw === 'cards') return !!t.cardId;
  if (pw === 'account') return !t.cardId;
  return paidWithKey(t) === pw;
}

export function paidWithLabel(key: string, cards: Pick<Card, 'id' | 'name'>[]): string {
  if (key === 'cards') return 'Todos os cartões';
  if (key === 'account') return 'Toda a conta';
  if (key === 'method:none') return 'Conta, forma não informada';
  if (key.startsWith('card:')) return cards.find((c) => c.id === key.slice(5))?.name ?? 'Cartão';
  return PAYMENT_METHOD_LABELS[key.slice(7) as keyof typeof PAYMENT_METHOD_LABELS] ?? key;
}

/** Opções do seletor "Pago com", agrupadas (cartões / conta). */
export function paidWithOptions(cards: Pick<Card, 'id' | 'name'>[]): { group: string; options: { value: PaidWith; label: string }[] }[] {
  const groups: { group: string; options: { value: PaidWith; label: string }[] }[] = [];
  if (cards.length) {
    groups.push({
      group: 'Cartão de crédito',
      options: [
        { value: 'cards', label: 'Todos os cartões' },
        ...cards.map((c) => ({ value: `card:${c.id}` as PaidWith, label: c.name })),
      ],
    });
  }
  groups.push({
    group: 'Conta',
    options: [
      { value: 'account', label: 'Toda a conta' },
      ...PAYMENT_METHODS.map((m) => ({ value: `method:${m}` as PaidWith, label: PAYMENT_METHOD_LABELS[m] })),
      { value: 'method:none', label: 'Forma não informada' },
    ],
  });
  return groups;
}

/** Lê o filtro guardado no navegador; qualquer coisa estranha vira "sem filtro". */
export function parseFilter(raw: string | null): Filter {
  if (!raw) return EMPTY_FILTER;
  try {
    const v = JSON.parse(raw) as Partial<Filter>;
    const categoryIds = Array.isArray(v.categoryIds)
      ? [...new Set(v.categoryIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64))].slice(
          0,
          MAX_FILTER_CATEGORIES,
        )
      : [];
    return { categoryIds, paidWith: isPaidWith(v.paidWith) ? v.paidWith : null };
  } catch {
    return EMPTY_FILTER;
  }
}

/** Parâmetros para /api/overview ('' sem filtro). */
export function filterQuery(f: Filter): string {
  let q = '';
  if (f.categoryIds.length) q += `&categories=${f.categoryIds.map(encodeURIComponent).join(',')}`;
  if (f.paidWith) q += `&paidWith=${encodeURIComponent(f.paidWith)}`;
  return q;
}

/**
 * Tira do filtro o que não existe mais (categoria excluída ou mesclada,
 * cartão excluído). Só com as listas carregadas: null = ainda carregando.
 */
export function reconcileFilter(f: Filter, categories: Category[] | null, cards: Card[] | null): Filter {
  let { categoryIds, paidWith } = f;
  if (categories) {
    const expense = new Set(categories.filter((c) => c.kind === 'EXPENSE').map((c) => c.id));
    categoryIds = categoryIds.filter((id) => expense.has(id));
  }
  if (cards && paidWith?.startsWith('card:') && !cards.some((c) => `card:${c.id}` === paidWith)) paidWith = null;
  return categoryIds.length === f.categoryIds.length && paidWith === f.paidWith ? f : { categoryIds, paidWith };
}

/**
 * Cor de cada grupo nos gráficos. Categorias podem ter a mesma cor (a paleta
 * tem 8); lado a lado, duas linhas iguais seriam ilegíveis. Repetida → a
 * próxima cor livre da paleta. A legenda sempre mostra nome + cor usada.
 */
export function chartColors(groups: { key: string; color: string }[]): Record<string, string> {
  const used = new Set<string>();
  const out: Record<string, string> = {};
  for (const g of groups) {
    let color = g.color.toUpperCase();
    if (used.has(color)) color = PALETTE.find((p) => !used.has(p.toUpperCase()))?.toUpperCase() ?? color;
    used.add(color);
    out[g.key] = color;
  }
  return out;
}

/** Despesa que passa no filtro (receitas nunca passam). */
export function matchesFilter(t: Pick<Transaction, 'kind' | 'categoryId' | 'cardId' | 'paymentMethod'>, f: Filter): boolean {
  if (t.kind !== 'EXPENSE') return false;
  if (f.categoryIds.length && !f.categoryIds.includes(t.categoryId)) return false;
  return matchesPaidWith(t, f.paidWith);
}

export interface FitaGroup {
  key: string;
  name: string;
  color: string;
  totalCents: number;
  scheduledCents: number;
}

/** Totais da Fita filtrada, um por categoria escolhida (ou um só, sem categoria). Nunca a soma delas. */
export function fitaGroups(
  transactions: Transaction[],
  f: Filter,
  today: string,
  categories: Map<string, Category>,
  cards: Pick<Card, 'id' | 'name'>[],
): FitaGroup[] {
  const groups: FitaGroup[] = f.categoryIds.length
    ? f.categoryIds.map((id) => {
        const c = categories.get(id);
        return { key: id, name: c?.name ?? '—', color: c?.color ?? '#6D6A62', totalCents: 0, scheduledCents: 0 };
      })
    : [{ key: 'all', name: f.paidWith ? paidWithLabel(f.paidWith, cards) : 'Despesas', color: '#142028', totalCents: 0, scheduledCents: 0 }];
  const byKey = new Map(groups.map((g) => [g.key, g]));
  for (const t of transactions) {
    if (!matchesFilter(t, f)) continue;
    const g = byKey.get(f.categoryIds.length ? t.categoryId : 'all');
    if (!g) continue;
    if (t.date > today) g.scheduledCents += t.amountCents;
    else g.totalCents += t.amountCents;
  }
  return groups;
}
