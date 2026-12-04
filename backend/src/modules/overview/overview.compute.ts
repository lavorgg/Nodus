import {
  addMonths,
  dayOfMonth,
  eachDay,
  monthBounds,
  weekdayOf,
} from '../../lib/dates';
import type { Kind } from '../../lib/validation';
import { NEUTRAL } from '../categories/defaults';

/**
 * Toda a matemática do painel, como função PURA: recebe dados já buscados,
 * devolve números. Sem Prisma, sem Express, sem relógio — por isso é testada
 * com dados sintéticos em overview.compute.test.ts.
 */

export interface CategoryIn {
  id: string;
  name: string;
  color: string;
  kind: Kind;
  budgetCents: number | null;
}

export interface TransactionIn {
  id: string;
  description: string;
  amountCents: number;
  date: string;
  categoryId: string;
  /** Presente quando a compra foi no cartão. */
  cardId?: string | null;
}

export interface OverviewInput {
  month: string; // mês exibido, YYYY-MM
  today: string; // "hoje" do usuário, YYYY-MM-DD
  categories: CategoryIn[];
  /** Lançamentos de (month - 11) até o fim de month. */
  transactions: TransactionIn[];
  /**
   * Soma por categoria e meio de pagamento de TODOS os lançamentos até o fim
   * de month (saldo). cardId null = conta; preenchido = cartão.
   */
  balanceSums: { categoryId: string; cardId?: string | null; sumCents: number }[];
  /** Total pago em faturas até o fim de month (saiu da conta, foi para o cartão). */
  cardPaymentsCents?: number;
  /** Parcelas de compras no cartão com data depois do fim de month. */
  futureInstallmentsCents?: number;
  /**
   * Empréstimos: o que falta receber até o fim do mês exibido (v4.4). Sai do
   * saldo em conta e, portanto, do Disponível; não é despesa (ver loans.balance).
   */
  receivableCents?: number;
}

export interface FlowNode {
  name: string;
  color: string;
  role: 'source' | 'hub' | 'sink' | 'saving' | 'deficit';
  valueCents: number;
}

export interface Overview {
  month: string;
  today: string;
  daysInMonth: number;
  /** Quantos dias do mês já "aconteceram" (0 para mês futuro, todos para mês passado). */
  elapsedDays: number;
  isCurrentMonth: boolean;
  totals: {
    incomeCents: number;
    expenseCents: number;
    netCents: number;
    savingsRate: number | null;
    /** Disponível de verdade: em conta − faturas a pagar (= tudo que entrou − tudo que saiu). */
    balanceCents: number;
    /** Parte das despesas do mês feita no cartão. */
    cardExpenseCents: number;
    /**
     * Lançamentos do mês exibido com data DEPOIS de hoje (parcelas do cartão,
     * contas digitadas com antecedência). Ficam fora de todos os totais "até
     * hoje" — senão a sobra até hoje, as comparações e o ritmo mentiriam —
     * e aparecem separados como "programado".
     */
    scheduled: { expenseCents: number; incomeCents: number; count: number };
    transactionCount: number;
    zeroSpendDays: number;
    previous: { incomeCents: number; expenseCents: number; netCents: number };
    /**
     * Mês anterior ATÉ O MESMO DIA. Comparar 6 dias deste mês com o mês
     * passado inteiro diria "você gastou 90% menos" todo começo de mês.
     */
    previousToDate: { incomeCents: number; expenseCents: number; day: number };
  };
  /**
   * Conta × cartão. A despesa conta na data da COMPRA; o dinheiro sai da conta
   * só quando a fatura é paga. Pagar fatura é transferência, não despesa.
   */
  account: {
    balanceCents: number; // dinheiro em conta
    cardsOwedCents: number; // compras no cartão ainda não pagas
    availableCents: number; // em conta − faturas a pagar
    futureInstallmentsCents: number; // parcelas que ainda vão cair em faturas futuras
    receivableCents: number; // empréstimos a receber (já fora do em conta e do disponível)
  };
  projection: { expenseCents: number; incomeCents: number; netCents: number; lowConfidence: boolean } | null;
  pace: {
    day: number;
    currentCents: number | null;
    previousCents: number | null;
    projectedCents: number | null;
    budgetCents: number | null;
  }[];
  categories: {
    id: string;
    name: string;
    color: string;
    kind: Kind;
    totalCents: number;
    /** Lançamentos do mês com data depois de hoje (ex.: parcela do dia 21). */
    scheduledCents: number;
    budgetCents: number | null;
    share: number;
    count: number;
  }[];
  flow: { nodes: FlowNode[]; links: { source: number; target: number; valueCents: number }[] } | null;
  months: { month: string; incomeCents: number; expenseCents: number; netCents: number }[];
  heatmap: { start: string; end: string; maxCents: number; days: Record<string, number> };
  weekdays: { weekday: number; totalCents: number; avgCents: number }[];
  top: { id: string; description: string; amountCents: number; date: string; categoryId: string }[];
}

const MAX_FLOW_SINKS = 6;
const MAX_FLOW_SOURCES = 4;

export function computeOverview(input: OverviewInput): Overview {
  const { month, today, categories, transactions } = input;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const kindOf = (t: TransactionIn): Kind | undefined => catById.get(t.categoryId)?.kind;

  const bounds = monthBounds(month);
  const prevMonth = addMonths(month, -1);
  const prevBounds = monthBounds(prevMonth);
  const windowStartMonth = addMonths(month, -11);
  const windowStart = `${windowStartMonth}-01`;

  const isCurrentMonth = today >= bounds.start && today <= bounds.end;
  const elapsedDays = today < bounds.start ? 0 : today > bounds.end ? bounds.days : dayOfMonth(today);

  // ---- agregações num único passe ----------------------------------------
  const monthlyIncome = new Map<string, number>();
  const monthlyExpense = new Map<string, number>();
  const dailyExpense = new Map<string, number>();
  const dailyIncome = new Map<string, number>();
  const catTotals = new Map<string, { total: number; count: number }>();
  const monthTx: TransactionIn[] = [];
  let cardExpenseCents = 0;

  // Até quando o mês exibido "já aconteceu": hoje (mês corrente ou futuro) ou o fim do mês (meses passados).
  const cutoff = today < bounds.end ? today : bounds.end;
  const scheduled = { expenseCents: 0, incomeCents: 0, count: 0 };
  const scheduledByCat = new Map<string, number>();

  for (const t of transactions) {
    const kind = kindOf(t);
    if (!kind || t.date < windowStart || t.date > bounds.end) continue;
    const m = t.date.slice(0, 7);

    if (t.date > cutoff) {
      if (m === month) {
        if (kind === 'INCOME') scheduled.incomeCents += t.amountCents;
        else scheduled.expenseCents += t.amountCents;
        scheduled.count += 1;
        scheduledByCat.set(t.categoryId, (scheduledByCat.get(t.categoryId) ?? 0) + t.amountCents);
      }
      continue;
    }

    if (kind === 'INCOME') {
      monthlyIncome.set(m, (monthlyIncome.get(m) ?? 0) + t.amountCents);
      dailyIncome.set(t.date, (dailyIncome.get(t.date) ?? 0) + t.amountCents);
    } else {
      monthlyExpense.set(m, (monthlyExpense.get(m) ?? 0) + t.amountCents);
      dailyExpense.set(t.date, (dailyExpense.get(t.date) ?? 0) + t.amountCents);
    }

    if (m === month) {
      monthTx.push(t);
      if (kind === 'EXPENSE' && t.cardId) cardExpenseCents += t.amountCents;
      const acc = catTotals.get(t.categoryId) ?? { total: 0, count: 0 };
      acc.total += t.amountCents;
      acc.count += 1;
      catTotals.set(t.categoryId, acc);
    }
  }

  const incomeCents = monthlyIncome.get(month) ?? 0;
  const expenseCents = monthlyExpense.get(month) ?? 0;
  const netCents = incomeCents - expenseCents;
  const prevIncome = monthlyIncome.get(prevMonth) ?? 0;
  const prevExpense = monthlyExpense.get(prevMonth) ?? 0;

  // ---- saldo: conta × cartão ------------------------------------------------
  // signed: receita +, despesa −. No cartão, receita = estorno (abate a fatura).
  let accountSigned = 0;
  let cardSigned = 0;
  for (const s of input.balanceSums) {
    const kind = catById.get(s.categoryId)?.kind;
    if (!kind) continue;
    const signed = kind === 'INCOME' ? s.sumCents : -s.sumCents;
    if (s.cardId) cardSigned += signed;
    else accountSigned += signed;
  }
  const paidToCards = input.cardPaymentsCents ?? 0;
  // Empréstimo saiu da conta e ainda não voltou: não está em conta nem disponível
  // até ser devolvido (decisão do Gabriel, 04/12/2026).
  const lent = input.receivableCents ?? 0;
  const account = {
    balanceCents: accountSigned - paidToCards - lent,
    cardsOwedCents: Math.max(0, -cardSigned - paidToCards),
    availableCents: accountSigned + cardSigned - lent,
    futureInstallmentsCents: input.futureInstallmentsCents ?? 0,
    receivableCents: Math.max(0, lent),
  };
  // Mesmo número de antes: tudo que entrou − tudo que saiu (por competência).
  const balanceCents = account.availableCents;

  // ---- ritmo de gasto (curvas acumuladas) ----------------------------------
  const totalBudget = categories
    .filter((c) => c.kind === 'EXPENSE' && c.budgetCents)
    .reduce((acc, c) => acc + (c.budgetCents ?? 0), 0);

  const cumulative = (start: string, days: number, source: Map<string, number> = dailyExpense): number[] => {
    const out: number[] = [];
    let running = 0;
    for (let d = 1; d <= days; d += 1) {
      const date = `${start.slice(0, 8)}${String(d).padStart(2, '0')}`;
      running += source.get(date) ?? 0;
      out.push(running);
    }
    return out;
  };
  const curCum = cumulative(bounds.start, bounds.days);
  const prevCum = cumulative(prevBounds.start, prevBounds.days);
  const prevIncomeCum = cumulative(prevBounds.start, prevBounds.days, dailyIncome);
  // Mês passado (ou mês inteiro, se o exibido já acabou) até o dia equivalente.
  const compareDay = Math.min(elapsedDays === 0 ? prevBounds.days : elapsedDays, prevBounds.days);
  const previousToDate = {
    incomeCents: compareDay > 0 ? (prevIncomeCum[compareDay - 1] ?? 0) : 0,
    expenseCents: compareDay > 0 ? (prevCum[compareDay - 1] ?? 0) : 0,
    day: compareDay,
  };
  const spentSoFar = elapsedDays > 0 ? (curCum[elapsedDays - 1] ?? 0) : 0;

  // ---- projeção --------------------------------------------------------------
  // Extrapolar linearmente os primeiros dias erra feio: gastos grandes e fixos
  // (aluguel no dia 10) ainda não aconteceram. Em vez disso:
  //   projeção(dia) = gasto até hoje + média, nos 3 meses anteriores, do que
  //                   foi gasto entre "hoje" e "dia" naqueles meses.
  // O formato da curva herda o calendário real do usuário (degrau no aluguel).
  const history = [1, 2, 3]
    .map((back) => {
      const m = addMonths(month, -back);
      const b = monthBounds(m);
      const cum = cumulative(b.start, b.days);
      return { cum, days: b.days, total: cum[b.days - 1] ?? 0 };
    })
    .filter((h) => h.total > 0);

  const cumAt = (h: { cum: number[]; days: number }, day: number) =>
    day <= 0 ? 0 : (h.cum[Math.min(day, h.days) - 1] ?? 0);

  const canProject = isCurrentMonth && elapsedDays >= 1;
  const projectedAt = (day: number): number => {
    if (history.length === 0) {
      // Sem histórico: único recurso honesto é o ritmo linear.
      return Math.round(spentSoFar + (spentSoFar / Math.max(elapsedDays, 1)) * (day - elapsedDays));
    }
    const remaining =
      history.reduce((acc, h) => acc + (cumAt(h, day) - cumAt(h, elapsedDays)), 0) / history.length;
    return Math.round(spentSoFar + remaining);
  };

  const pace = curCum.map((value, i) => {
    const day = i + 1;
    const prevIdx = Math.min(day, prevBounds.days) - 1;
    return {
      day,
      currentCents: day <= elapsedDays ? value : null,
      previousCents: prevCum[prevIdx] ?? null,
      projectedCents: canProject && day >= elapsedDays ? projectedAt(day) : null,
      budgetCents: totalBudget > 0 ? Math.round((totalBudget * day) / bounds.days) : null,
    };
  });

  // Mesmo método para receitas: no dia 3, o salário do dia 5 ainda não entrou,
  // e uma sobra projetada só com receitas já recebidas mostraria um rombo falso.
  const incomeHistory = [1, 2, 3].map((back) => {
    const b = monthBounds(addMonths(month, -back));
    return { cum: cumulative(b.start, b.days, dailyIncome), days: b.days };
  });
  const projectedIncome = (() => {
    if (!canProject) return incomeCents;
    const withData = incomeHistory.filter((h) => (h.cum[h.days - 1] ?? 0) > 0);
    if (withData.length === 0) return incomeCents;
    const remaining =
      withData.reduce((acc, h) => acc + (cumAt(h, bounds.days) - cumAt(h, elapsedDays)), 0) / withData.length;
    return Math.round(incomeCents + remaining);
  })();

  const projection = canProject
    ? (() => {
        const projectedExpense = projectedAt(bounds.days);
        return {
          expenseCents: projectedExpense,
          incomeCents: projectedIncome,
          netCents: projectedIncome - projectedExpense,
          lowConfidence: history.length < 2,
        };
      })()
    : null;

  let zeroSpendDays = 0;
  for (let d = 1; d <= elapsedDays; d += 1) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (!dailyExpense.get(date)) zeroSpendDays += 1;
  }

  // ---- categorias do mês --------------------------------------------------
  const kindTotal = (k: Kind) => (k === 'INCOME' ? incomeCents : expenseCents);
  const categoryRows = categories
    .map((c) => {
      const acc = catTotals.get(c.id) ?? { total: 0, count: 0 };
      return {
        id: c.id,
        name: c.name,
        color: c.color,
        kind: c.kind,
        totalCents: acc.total,
        scheduledCents: scheduledByCat.get(c.id) ?? 0,
        budgetCents: c.kind === 'EXPENSE' ? c.budgetCents : null,
        share: kindTotal(c.kind) > 0 ? acc.total / kindTotal(c.kind) : 0,
        count: acc.count,
      };
    })
    .filter((c) => c.totalCents > 0 || c.scheduledCents > 0 || c.budgetCents)
    .sort((a, b) => b.totalCents - a.totalCents);

  // ---- fluxo (sankey): receitas → mês → despesas + sobra -------------------
  const flow = buildFlow(categoryRows, incomeCents, expenseCents);

  // ---- 12 meses --------------------------------------------------------------
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(windowStartMonth, i);
    const inc = monthlyIncome.get(m) ?? 0;
    const exp = monthlyExpense.get(m) ?? 0;
    return { month: m, incomeCents: inc, expenseCents: exp, netCents: inc - exp };
  });

  // ---- calendário (despesa por dia) ----------------------------------------
  const heatDays: Record<string, number> = {};
  let maxCents = 0;
  for (const [date, cents] of dailyExpense) {
    if (date < windowStart || date > bounds.end) continue;
    heatDays[date] = cents;
    if (cents > maxCents) maxCents = cents;
  }

  // ---- dias da semana: média por OCORRÊNCIA do dia, não soma bruta ---------
  // (um ano tem 52 ou 53 de cada dia; somar puniria o dia que aparece mais.)
  const lastObserved = today < bounds.end ? today : bounds.end;
  const occurrences = new Array<number>(7).fill(0);
  const weekdayTotals = new Array<number>(7).fill(0);
  if (lastObserved >= windowStart) {
    for (const date of eachDay(windowStart, lastObserved)) {
      const wd = weekdayOf(date);
      occurrences[wd] = (occurrences[wd] ?? 0) + 1;
      weekdayTotals[wd] = (weekdayTotals[wd] ?? 0) + (dailyExpense.get(date) ?? 0);
    }
  }
  const weekdays = weekdayTotals.map((total, weekday) => ({
    weekday,
    totalCents: total,
    avgCents: (occurrences[weekday] ?? 0) > 0 ? Math.round(total / (occurrences[weekday] ?? 1)) : 0,
  }));

  // ---- maiores despesas do mês --------------------------------------------
  const top = monthTx
    .filter((t) => kindOf(t) === 'EXPENSE')
    .sort((a, b) => b.amountCents - a.amountCents || a.date.localeCompare(b.date))
    .slice(0, 5)
    .map(({ id, description, amountCents, date, categoryId }) => ({ id, description, amountCents, date, categoryId }));

  return {
    month,
    today,
    daysInMonth: bounds.days,
    elapsedDays,
    isCurrentMonth,
    totals: {
      incomeCents,
      expenseCents,
      netCents,
      savingsRate: incomeCents > 0 ? netCents / incomeCents : null,
      balanceCents,
      cardExpenseCents,
      scheduled,
      transactionCount: monthTx.length,
      zeroSpendDays,
      previous: { incomeCents: prevIncome, expenseCents: prevExpense, netCents: prevIncome - prevExpense },
      previousToDate,
    },
    account,
    projection,
    pace,
    categories: categoryRows,
    flow,
    months,
    heatmap: { start: windowStart, end: bounds.end, maxCents, days: heatDays },
    weekdays,
    top,
  };
}

type CategoryRow = Overview['categories'][number];

function collapse(rows: CategoryRow[], max: number, otherLabel: string, otherColor: string) {
  const sorted = rows.filter((r) => r.totalCents > 0).sort((a, b) => b.totalCents - a.totalCents);
  if (sorted.length <= max) return sorted.map((r) => ({ name: r.name, color: r.color, value: r.totalCents }));
  const head = sorted.slice(0, max - 1).map((r) => ({ name: r.name, color: r.color, value: r.totalCents }));
  const rest = sorted.slice(max - 1).reduce((acc, r) => acc + r.totalCents, 0);
  return [...head, { name: otherLabel, color: otherColor, value: rest }];
}

export function buildFlow(rows: CategoryRow[], incomeCents: number, expenseCents: number): Overview['flow'] {
  if (incomeCents === 0 && expenseCents === 0) return null;

  const sources = collapse(rows.filter((r) => r.kind === 'INCOME'), MAX_FLOW_SOURCES, 'Outras receitas', NEUTRAL);
  const sinks = collapse(rows.filter((r) => r.kind === 'EXPENSE'), MAX_FLOW_SINKS, 'Outras despesas', NEUTRAL);

  const nodes: FlowNode[] = [];
  const links: { source: number; target: number; valueCents: number }[] = [];

  for (const s of sources) nodes.push({ name: s.name, color: s.color, role: 'source', valueCents: s.value });

  // Gastou mais do que entrou: a diferença saiu do saldo guardado.
  const deficit = expenseCents - incomeCents;
  if (deficit > 0) nodes.push({ name: 'Do saldo', color: '#B4372B', role: 'deficit', valueCents: deficit });

  const hub = nodes.length;
  nodes.push({ name: 'Mês', color: '#142028', role: 'hub', valueCents: Math.max(incomeCents, expenseCents) });
  for (let i = 0; i < hub; i += 1) links.push({ source: i, target: hub, valueCents: nodes[i]!.valueCents });

  for (const s of sinks) {
    nodes.push({ name: s.name, color: s.color, role: 'sink', valueCents: s.value });
    links.push({ source: hub, target: nodes.length - 1, valueCents: s.value });
  }

  const saving = incomeCents - expenseCents;
  if (saving > 0) {
    nodes.push({ name: 'Sobra', color: '#1D6B4F', role: 'saving', valueCents: saving });
    links.push({ source: hub, target: nodes.length - 1, valueCents: saving });
  }

  return { nodes, links };
}
