export type Kind = 'INCOME' | 'EXPENSE';

/** Como saiu/entrou da CONTA. Cartão de crédito não entra aqui: é o próprio cartão. */
export type PaymentMethod = 'PIX' | 'DEBITO' | 'DINHEIRO' | 'BOLETO' | 'CHEQUE' | 'TRANSFERENCIA';

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  color: string;
  budgetCents: number | null;
  position: number;
  transactionCount: number;
}

export interface Transaction {
  id: string;
  description: string;
  amountCents: number;
  date: string; // YYYY-MM-DD
  categoryId: string;
  kind: Kind;
  /** null = saiu/entrou direto da conta */
  cardId: string | null;
  /** "AAAA-MM" do vencimento da fatura */
  statement: string | null;
  installmentGroup: string | null;
  installmentIndex: number | null;
  installmentCount: number | null;
  /** Forma quando saiu da conta; null no cartão ou quando não informada. */
  paymentMethod: PaymentMethod | null;
  /** Observação livre; numa compra parcelada, a mesma em todas as parcelas. */
  note: string | null;
  createdAt: string;
  /** Só no cliente: lançamento otimista ainda não confirmado pela API. */
  pending?: boolean;
}

/** Pagamento de fatura: tira da conta, zera o cartão — não é despesa. */
export interface CardPayment {
  id: string;
  cardId: string;
  statement: string;
  amountCents: number;
  date: string;
  createdAt?: string;
}

export type StatementStatus = 'future' | 'open' | 'closed' | 'overdue' | 'paid';

export interface StatementSummary {
  statement: string;
  closingDate: string;
  dueDate: string;
  totalCents: number;
  paidCents: number;
  remainingCents: number;
  status: StatementStatus;
  count: number;
}

export interface Card {
  id: string;
  name: string;
  color: string;
  closingDay: number;
  dueDay: number;
  limitCents: number | null;
  transactionCount: number;
  owedCents: number;
  futureCents: number;
  availableLimitCents: number | null;
  statements: StatementSummary[];
}

export interface StatementDetail {
  items: (Pick<Transaction, 'id' | 'description' | 'amountCents' | 'date' | 'categoryId' | 'kind' | 'installmentIndex' | 'installmentCount'>)[];
  payments: Pick<CardPayment, 'id' | 'amountCents' | 'date'>[];
}

export interface MemoryEntry {
  description: string;
  categoryId: string;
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
  elapsedDays: number;
  isCurrentMonth: boolean;
  totals: {
    incomeCents: number;
    expenseCents: number;
    netCents: number;
    savingsRate: number | null;
    balanceCents: number;
    cardExpenseCents: number;
    scheduled: { expenseCents: number; incomeCents: number; count: number };
    transactionCount: number;
    zeroSpendDays: number;
    previous: { incomeCents: number; expenseCents: number; netCents: number };
    previousToDate: { incomeCents: number; expenseCents: number; day: number };
  };
  account: {
    balanceCents: number;
    cardsOwedCents: number;
    availableCents: number;
    futureInstallmentsCents: number;
    /** Empréstimos a receber até o fim do mês (já fora do em conta e do disponível). Ausente em API antiga. */
    receivableCents?: number;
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
  /** "Com o que você pagou": despesas do mês até hoje por cartão e por forma. */
  paidWith: PaidWithRow[];
  /** Presente quando o Painel pede filtros (v4.2); saldo e faturas acima continuam sem filtro. */
  filtered: FilteredOverview | null;
}

/** "Pago com": cards | account | card:<id> | method:<FORMA> | method:none */
export type PaidWith = 'cards' | 'account' | `card:${string}` | `method:${PaymentMethod}` | 'method:none';

export interface PaidWithRow {
  key: string;
  label: string;
  color: string;
  totalCents: number;
  share: number;
}

export interface FilterGroup {
  /** id da categoria, ou "all" quando o filtro é só "pago com". */
  key: string;
  name: string;
  color: string;
  totalCents: number;
  scheduledCents: number;
  count: number;
  /** null = sem dado para comparar (ex.: forma registrada só desde a v4.1). */
  previousToDateCents: number | null;
  previousCents: number | null;
  projection: { cents: number; lowConfidence: boolean } | null;
  budgetCents: number | null;
  pace: { current: (number | null)[]; previous: (number | null)[]; projected: (number | null)[] };
}

export interface FilteredOverview {
  filter: { categoryIds: string[]; paidWith: PaidWith | null; paidWithLabel: string | null };
  dataFrom: string | null;
  compareDay: number;
  groups: FilterGroup[];
  months: { month: string; values: Record<string, number | null> }[];
  weekdays: { weekday: number; values: Record<string, number> }[];
  heatmap: Overview['heatmap'] | null;
  breakdown: {
    by: 'paidWith' | 'category';
    rows: { key: string; label: string; color: string; values: Record<string, number> }[];
  };
  top: { id: string; description: string; amountCents: number; date: string; categoryId: string; paidWith: string }[];
}

/** Empréstimo "a receber" (v4.4): saiu da conta, não é despesa, deve voltar. */
export interface Loan {
  id: string;
  person: string;
  amountCents: number;
  date: string;
  paymentMethod: PaymentMethod | null;
  note: string | null;
  repaidCents: number;
  writtenOffCents: number;
  outstandingCents: number;
  status: 'open' | 'repaid' | 'written_off';
  repayments: { id: string; amountCents: number; date: string }[];
  writeOffTransaction: { id: string; amountCents: number; date: string; categoryId: string } | null;
}
