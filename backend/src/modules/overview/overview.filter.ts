import { addDays, addMonths, dayOfMonth, eachDay, monthBounds, weekdayOf } from '../../lib/dates';
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type Kind, type PaymentMethod } from '../../lib/validation';

/**
 * Filtros do Painel (v4.2), como função PURA — igual ao overview.compute:
 * recebe dados já buscados, devolve números, testada com dados sintéticos.
 *
 * Regras combinadas com o Gabriel:
 *  - Só DESPESAS. Receitas não entram em nada filtrado.
 *  - Várias categorias ficam LADO A LADO: cada uma é um "grupo" com seus
 *    próprios números e séries. Nunca há uma soma das selecionadas.
 *  - "Pago com" é uma escolha só (um cartão, uma forma, todos os cartões ou
 *    toda a conta). Sem categoria escolhida, o grupo único é "tudo que foi
 *    pago assim".
 *  - Cartão filtra pela data da COMPRA (como todo o Painel), não pela fatura.
 *  - Forma de pagamento só existe desde a v4.1. Filtrando por uma forma, o
 *    período anterior ao primeiro lançamento com forma é "sem dado" (null),
 *    não zero: senão o mês passado apareceria como R$ 0 e a comparação
 *    diria "+400%".
 */

export const MAX_FILTER_CATEGORIES = 6;

/** "Pago com": cards | account | card:<id> | method:<FORMA> | method:none */
export type PaidWith = 'cards' | 'account' | `card:${string}` | `method:${PaymentMethod}` | 'method:none';

export const PAID_WITH_RE = new RegExp(`^(cards|account|card:[A-Za-z0-9-]{1,64}|method:(${PAYMENT_METHODS.join('|')}|none))$`);

export interface FilterCategoryIn {
  id: string;
  name: string;
  color: string;
  kind: Kind;
  budgetCents: number | null;
}

export interface FilterCardIn {
  id: string;
  name: string;
  color: string;
}

export interface FilterTransactionIn {
  id: string;
  description: string;
  amountCents: number;
  date: string;
  categoryId: string;
  cardId?: string | null;
  paymentMethod?: string | null;
}

export interface OverviewFilter {
  categoryIds: string[];
  paidWith: PaidWith | null;
}

const NEUTRAL_INK = '#4A5A60';

/** Chave de "pago com" de UM lançamento: o cartão, a forma, ou "forma não informada". */
export function paidWithKey(t: { cardId?: string | null; paymentMethod?: string | null }): string {
  if (t.cardId) return `card:${t.cardId}`;
  return t.paymentMethod ? `method:${t.paymentMethod}` : 'method:none';
}

export function matchesPaidWith(t: { cardId?: string | null; paymentMethod?: string | null }, pw: PaidWith | null): boolean {
  if (!pw) return true;
  if (pw === 'cards') return !!t.cardId;
  if (pw === 'account') return !t.cardId;
  return paidWithKey(t) === pw;
}

export function paidWithLabel(key: string, cardsById: Map<string, FilterCardIn>): string {
  if (key === 'cards') return 'Todos os cartões';
  if (key === 'account') return 'Toda a conta';
  if (key === 'method:none') return 'Conta, forma não informada';
  if (key.startsWith('card:')) return cardsById.get(key.slice(5))?.name ?? 'Cartão';
  const method = key.slice(7) as PaymentMethod;
  return PAYMENT_METHOD_LABELS[method] ?? key;
}

function paidWithColor(key: string, cardsById: Map<string, FilterCardIn>): string {
  if (key.startsWith('card:')) return cardsById.get(key.slice(5))?.color ?? NEUTRAL_INK;
  return NEUTRAL_INK;
}

/**
 * Mantém só o que existe e pertence à pessoa: categorias de DESPESA dela (na
 * ordem pedida, sem repetir, até 6) e um cartão dela. O resto é ignorado —
 * um filtro guardado no navegador pode apontar para algo que foi excluído.
 */
export function resolveFilter(
  requested: { categoryIds?: string[]; paidWith?: string | null } | undefined,
  categories: FilterCategoryIn[],
  cards: FilterCardIn[],
): OverviewFilter | null {
  if (!requested) return null;
  const expense = new Set(categories.filter((c) => c.kind === 'EXPENSE').map((c) => c.id));
  const categoryIds = [...new Set(requested.categoryIds ?? [])].filter((id) => expense.has(id)).slice(0, MAX_FILTER_CATEGORIES);
  let paidWith: PaidWith | null = null;
  const pw = requested.paidWith;
  if (pw && PAID_WITH_RE.test(pw)) {
    if (!pw.startsWith('card:') || cards.some((c) => `card:${c.id}` === pw)) paidWith = pw as PaidWith;
  }
  return categoryIds.length || paidWith ? { categoryIds, paidWith } : null;
}

export interface PaidWithRow {
  key: string;
  label: string;
  color: string;
  totalCents: number;
  share: number;
}

/** "Com o que você pagou": despesas do mês (até hoje) por cartão e por forma. Painel sem filtro. */
export function paidWithBreakdown(input: {
  month: string;
  today: string;
  categories: FilterCategoryIn[];
  cards: FilterCardIn[];
  transactions: FilterTransactionIn[];
}): PaidWithRow[] {
  const kind = new Map(input.categories.map((c) => [c.id, c.kind]));
  const cardsById = new Map(input.cards.map((c) => [c.id, c]));
  const bounds = monthBounds(input.month);
  const cutoff = input.today < bounds.end ? input.today : bounds.end;
  const totals = new Map<string, number>();
  let all = 0;
  for (const t of input.transactions) {
    if (kind.get(t.categoryId) !== 'EXPENSE' || t.date < bounds.start || t.date > cutoff) continue;
    const key = paidWithKey(t);
    totals.set(key, (totals.get(key) ?? 0) + t.amountCents);
    all += t.amountCents;
  }
  return [...totals.entries()]
    .map(([key, totalCents]) => ({
      key,
      label: paidWithLabel(key, cardsById),
      color: paidWithColor(key, cardsById),
      totalCents,
      share: all > 0 ? totalCents / all : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

export interface FilterGroup {
  /** id da categoria, ou "all" quando o filtro é só "pago com". */
  key: string;
  name: string;
  color: string;
  /** Gasto no mês até hoje (o que tem data depois de hoje fica em scheduledCents). */
  totalCents: number;
  scheduledCents: number;
  count: number;
  /** Mês passado até o mesmo dia; null = sem dado para comparar. */
  previousToDateCents: number | null;
  /** Mês passado inteiro; null = sem dado. */
  previousCents: number | null;
  projection: { cents: number; lowConfidence: boolean } | null;
  /** Só com filtro SÓ por categoria: o orçamento é da categoria inteira, não de um cartão. */
  budgetCents: number | null;
  pace: { current: (number | null)[]; previous: (number | null)[]; projected: (number | null)[] };
}

export interface FilteredOverview {
  filter: OverviewFilter & { paidWithLabel: string | null };
  /** Com filtro por forma: primeiro dia com forma registrada. Antes disso, "sem dado". */
  dataFrom: string | null;
  compareDay: number;
  groups: FilterGroup[];
  /** 12 meses; null = sem dado naquele mês (antes da primeira forma registrada). */
  months: { month: string; values: Record<string, number | null> }[];
  weekdays: { weekday: number; values: Record<string, number> }[];
  /** Calendário só com UM grupo: uma cor por dia não mostra duas categorias sem misturar. */
  heatmap: { start: string; end: string; maxCents: number; days: Record<string, number> } | null;
  /**
   * Quebra do mês: com categorias escolhidas, por meio de pagamento (cada
   * categoria com seu valor, lado a lado); sem categoria, por categoria.
   */
  breakdown: {
    by: 'paidWith' | 'category';
    rows: { key: string; label: string; color: string; values: Record<string, number> }[];
  };
  top: { id: string; description: string; amountCents: number; date: string; categoryId: string; paidWith: string }[];
}

export function computeFiltered(input: {
  month: string;
  today: string;
  categories: FilterCategoryIn[];
  cards: FilterCardIn[];
  transactions: FilterTransactionIn[];
  filter: OverviewFilter;
  /** Data do primeiro lançamento com forma de pagamento (qualquer forma); null se nunca houve. */
  firstMethodDate: string | null;
}): FilteredOverview {
  const { month, today, categories, cards, transactions, filter } = input;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const cardsById = new Map(cards.map((c) => [c.id, c]));

  const bounds = monthBounds(month);
  const prevMonth = addMonths(month, -1);
  const prevBounds = monthBounds(prevMonth);
  const windowStartMonth = addMonths(month, -11);
  const windowStart = `${windowStartMonth}-01`;
  const isCurrentMonth = today >= bounds.start && today <= bounds.end;
  const elapsedDays = today < bounds.start ? 0 : today > bounds.end ? bounds.days : dayOfMonth(today);
  const cutoff = today < bounds.end ? today : bounds.end;

  // Filtro por uma forma específica: só há dado desde a primeira forma registrada.
  const byMethod = !!filter.paidWith && filter.paidWith.startsWith('method:') && filter.paidWith !== 'method:none';
  const dataFrom = byMethod ? (input.firstMethodDate ?? addDays(bounds.end, 1)) : null;
  const known = (start: string) => !dataFrom || start >= dataFrom;
  const monthKnown = (m: string) => !dataFrom || m >= dataFrom.slice(0, 7);

  // ---- grupos ------------------------------------------------------------
  const selected = filter.categoryIds.map((id) => catById.get(id)).filter((c): c is FilterCategoryIn => !!c && c.kind === 'EXPENSE');
  const defs = selected.length
    ? selected.map((c) => ({ key: c.id, name: c.name, color: c.color, budgetCents: filter.paidWith ? null : c.budgetCents }))
    : [{ key: 'all', name: filter.paidWith ? paidWithLabel(filter.paidWith, cardsById) : 'Despesas', color: '#142028', budgetCents: null }];
  const groupKeyOf = (t: FilterTransactionIn): string | null => {
    if (catById.get(t.categoryId)?.kind !== 'EXPENSE' || !matchesPaidWith(t, filter.paidWith)) return null;
    if (!selected.length) return 'all';
    return selected.some((c) => c.id === t.categoryId) ? t.categoryId : null;
  };

  type Acc = { daily: Map<string, number>; monthly: Map<string, number>; total: number; scheduled: number; count: number };
  const acc = new Map<string, Acc>(defs.map((d) => [d.key, { daily: new Map(), monthly: new Map(), total: 0, scheduled: 0, count: 0 }]));
  const monthTx: (FilterTransactionIn & { group: string })[] = [];

  for (const t of transactions) {
    if (t.date < windowStart || t.date > bounds.end) continue;
    const g = groupKeyOf(t);
    if (!g) continue;
    const a = acc.get(g)!;
    const m = t.date.slice(0, 7);
    if (t.date > cutoff) {
      if (m === month) a.scheduled += t.amountCents;
      continue;
    }
    a.daily.set(t.date, (a.daily.get(t.date) ?? 0) + t.amountCents);
    a.monthly.set(m, (a.monthly.get(m) ?? 0) + t.amountCents);
    if (m === month) {
      a.total += t.amountCents;
      a.count += 1;
      monthTx.push({ ...t, group: g });
    }
  }

  const cumulative = (daily: Map<string, number>, start: string, days: number): number[] => {
    const out: number[] = [];
    let running = 0;
    for (let d = 1; d <= days; d += 1) {
      running += daily.get(`${start.slice(0, 8)}${String(d).padStart(2, '0')}`) ?? 0;
      out.push(running);
    }
    return out;
  };
  const cumAt = (h: { cum: number[]; days: number }, day: number) => (day <= 0 ? 0 : (h.cum[Math.min(day, h.days) - 1] ?? 0));

  const compareDay = Math.min(elapsedDays === 0 ? prevBounds.days : elapsedDays, prevBounds.days);
  const prevKnown = known(prevBounds.start);
  const canProject = isCurrentMonth && elapsedDays >= 1;

  const groups: FilterGroup[] = defs.map((d) => {
    const a = acc.get(d.key)!;
    const curCum = cumulative(a.daily, bounds.start, bounds.days);
    const prevCum = cumulative(a.daily, prevBounds.start, prevBounds.days);
    const spentSoFar = elapsedDays > 0 ? (curCum[elapsedDays - 1] ?? 0) : 0;

    // Mesma projeção do Painel sem filtro, só com os meses que têm dado.
    const history = [1, 2, 3]
      .map((back) => monthBounds(addMonths(month, -back)))
      .filter((b) => known(b.start))
      .map((b) => {
        const cum = cumulative(a.daily, b.start, b.days);
        return { cum, days: b.days, total: cum[b.days - 1] ?? 0 };
      })
      .filter((h) => h.total > 0);
    const projectedAt = (day: number): number => {
      if (history.length === 0) return Math.round(spentSoFar + (spentSoFar / Math.max(elapsedDays, 1)) * (day - elapsedDays));
      const remaining = history.reduce((s, h) => s + (cumAt(h, day) - cumAt(h, elapsedDays)), 0) / history.length;
      return Math.round(spentSoFar + remaining);
    };

    return {
      key: d.key,
      name: d.name,
      color: d.color,
      totalCents: a.total,
      scheduledCents: a.scheduled,
      count: a.count,
      previousToDateCents: prevKnown ? (compareDay > 0 ? (prevCum[compareDay - 1] ?? 0) : 0) : null,
      previousCents: prevKnown ? (a.monthly.get(prevMonth) ?? 0) : null,
      projection: canProject ? { cents: projectedAt(bounds.days), lowConfidence: history.length < 2 } : null,
      budgetCents: d.budgetCents,
      pace: {
        current: curCum.map((v, i) => (i + 1 <= elapsedDays ? v : null)),
        previous: curCum.map((_, i) => (prevKnown ? (prevCum[Math.min(i + 1, prevBounds.days) - 1] ?? null) : null)),
        projected: curCum.map((_, i) => (canProject && i + 1 >= elapsedDays ? projectedAt(i + 1) : null)),
      },
    };
  });

  // ---- 12 meses --------------------------------------------------------
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(windowStartMonth, i);
    const values: Record<string, number | null> = {};
    for (const d of defs) values[d.key] = monthKnown(m) ? (acc.get(d.key)!.monthly.get(m) ?? 0) : null;
    return { month: m, values };
  });

  // ---- dias da semana: média por ocorrência, só no período com dado ----------
  const from = dataFrom && dataFrom > windowStart ? dataFrom : windowStart;
  const lastObserved = today < bounds.end ? today : bounds.end;
  const occurrences = new Array<number>(7).fill(0);
  const totals = defs.map(() => new Array<number>(7).fill(0));
  if (lastObserved >= from) {
    for (const date of eachDay(from, lastObserved)) {
      const wd = weekdayOf(date);
      occurrences[wd] = (occurrences[wd] ?? 0) + 1;
      defs.forEach((d, i) => {
        totals[i]![wd] = (totals[i]![wd] ?? 0) + (acc.get(d.key)!.daily.get(date) ?? 0);
      });
    }
  }
  const weekdays = Array.from({ length: 7 }, (_, weekday) => {
    const values: Record<string, number> = {};
    defs.forEach((d, i) => {
      const n = occurrences[weekday] ?? 0;
      values[d.key] = n > 0 ? Math.round((totals[i]![weekday] ?? 0) / n) : 0;
    });
    return { weekday, values };
  });

  // ---- calendário: só com um grupo ----------------------------------------
  let heatmap: FilteredOverview['heatmap'] = null;
  if (defs.length === 1) {
    const days: Record<string, number> = {};
    let maxCents = 0;
    for (const [date, cents] of acc.get(defs[0]!.key)!.daily) {
      if (date < from || date > bounds.end) continue;
      days[date] = cents;
      if (cents > maxCents) maxCents = cents;
    }
    heatmap = { start: from, end: bounds.end, maxCents, days };
  }

  // ---- quebra do mês ------------------------------------------------------
  const rowsMap = new Map<string, { key: string; label: string; color: string; values: Record<string, number> }>();
  const by: 'paidWith' | 'category' = selected.length ? 'paidWith' : 'category';
  for (const t of monthTx) {
    const key = by === 'paidWith' ? paidWithKey(t) : t.categoryId;
    let row = rowsMap.get(key);
    if (!row) {
      const cat = catById.get(t.categoryId);
      row = {
        key,
        label: by === 'paidWith' ? paidWithLabel(key, cardsById) : (cat?.name ?? '—'),
        color: by === 'paidWith' ? paidWithColor(key, cardsById) : (cat?.color ?? NEUTRAL_INK),
        values: Object.fromEntries(defs.map((d) => [d.key, 0])),
      };
      rowsMap.set(key, row);
    }
    row.values[t.group] = (row.values[t.group] ?? 0) + t.amountCents;
  }
  // Ordem pelo maior valor de um grupo (ordenar não soma nada na tela).
  const peak = (r: { values: Record<string, number> }) => Math.max(...Object.values(r.values));
  const breakdown = { by, rows: [...rowsMap.values()].sort((a, b) => peak(b) - peak(a)) };

  const top = monthTx
    .sort((a, b) => b.amountCents - a.amountCents || a.date.localeCompare(b.date))
    .slice(0, 5)
    .map((t) => ({
      id: t.id,
      description: t.description,
      amountCents: t.amountCents,
      date: t.date,
      categoryId: t.categoryId,
      paidWith: paidWithLabel(paidWithKey(t), cardsById),
    }));

  return {
    filter: { ...filter, paidWithLabel: filter.paidWith ? paidWithLabel(filter.paidWith, cardsById) : null },
    dataFrom,
    compareDay,
    groups,
    months,
    weekdays,
    heatmap,
    breakdown,
    top,
  };
}
