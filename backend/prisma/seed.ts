/**
 * Seed de demonstração: 13 meses de vida financeira plausível, relativos a
 * HOJE (então o painel sempre tem dados recentes). Usa PRNG com semente fixa:
 * rodar duas vezes gera exatamente os mesmos lançamentos.
 *
 *   npm run db:seed     → recria a conta demo@nodus.app (senha: nodus1234)
 */
import { configureDatabase, createPrismaClient } from '../src/config/database';
import { env } from '../src/config/env';
import { randomUUID } from 'node:crypto';
import { addMonths, daysInMonth, todayIn, weekdayOf } from '../src/lib/dates';
import { TERMS_VERSION } from '../src/lib/legal';
import { hashPassword } from '../src/lib/password';
import { addMonthsToDate, dueDate, splitInstallments, statementFor } from '../src/lib/statements';
import { DEFAULT_CATEGORIES } from '../src/modules/categories/defaults';

const DEMO_EMAIL = 'demo@nodus.app';
const DEMO_PASSWORD = 'nodus1234';

// ~5% acima da média mensal que o próprio seed gera: meses normais ficam dentro,
// meses atípicos estouram — a demonstração mostra os dois estados.
const BUDGETS: Record<string, number> = {
  Mercado: 1_700_00,
  Compras: 750_00,
  Transporte: 650_00,
  Restaurantes: 500_00,
  Assinaturas: 340_00,
  Lazer: 320_00,
};

// mulberry32: PRNG pequeno e determinístico
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = rng(20261006);
const between = (min: number, max: number) => Math.round((min + rand() * (max - min)) * 100);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
const chance = (p: number) => rand() < p;

type CardKey = 'nubank' | 'inter';

// Dois ciclos diferentes de propósito: um fecha num mês e vence no seguinte,
// o outro fecha e vence no mesmo mês.
const CARDS: Record<CardKey, { name: string; color: string; closingDay: number; dueDay: number; limitCents: number }> = {
  nubank: { name: 'Nubank', color: '#6D50C2', closingDay: 28, dueDay: 5, limitCents: 9_000_00 },
  inter: { name: 'Inter', color: '#B8700A', closingDay: 3, dueDay: 10, limitCents: 8_000_00 },
};

interface Draft {
  category: string;
  kind: 'INCOME' | 'EXPENSE';
  description: string;
  amountCents: number;
  date: string;
  card?: CardKey;
  installments?: number; // amountCents é o total
}

function generate(today: string): Draft[] {
  const out: Draft[] = [];
  const firstMonth = addMonths(today.slice(0, 7), -12);

  for (let i = 0; i <= 12; i += 1) {
    const month = addMonths(firstMonth, i);
    const days = daysInMonth(month);
    const at = (d: number) => `${month}-${String(Math.min(d, days)).padStart(2, '0')}`;
    const add = (
      category: string,
      kind: Draft['kind'],
      description: string,
      amountCents: number,
      date: string,
      card?: CardKey,
      installments?: number,
    ) => {
      if (date <= today) out.push({ category, kind, description, amountCents, date, card, installments });
    };
    const isDecember = month.endsWith('-12');

    // Receitas
    add('Salário', 'INCOME', 'Salário', 7_250_00, at(5));
    if (isDecember) add('Salário', 'INCOME', '13º salário', 7_250_00, at(18));
    add('Rendimentos', 'INCOME', 'Rendimento CDB', between(48, 96), at(1));
    if (chance(0.55)) add('Extra', 'INCOME', pick(['Freela landing page', 'Freela consultoria', 'Venda usado']), between(350, 1600), at(8 + Math.floor(rand() * 18)));

    // Fixos
    add('Moradia', 'EXPENSE', 'Aluguel', 2_100_00, at(10));
    add('Moradia', 'EXPENSE', 'Condomínio', 480_00, at(10));
    add('Moradia', 'EXPENSE', 'Conta de luz', between(140, 260), at(15));
    add('Moradia', 'EXPENSE', 'Internet', 119_90, at(12));
    add('Assinaturas', 'EXPENSE', 'Streaming', 44_90, at(3), 'nubank');
    add('Assinaturas', 'EXPENSE', 'Música', 21_90, at(14), 'nubank');
    add('Assinaturas', 'EXPENSE', 'Academia', 109_90, at(6));
    add('Assinaturas', 'EXPENSE', 'Curso online', 149_00, at(8));

    // Variáveis, dia a dia
    for (let d = 1; d <= days; d += 1) {
      const date = at(d);
      const wd = weekdayOf(date);
      const weekend = wd === 0 || wd === 6;

      if (wd === 6) add('Mercado', 'EXPENSE', 'Mercado do mês', between(190, 430), date, 'inter');
      if (chance(0.22)) add('Mercado', 'EXPENSE', pick(['Padaria', 'Hortifruti', 'Açougue', 'Mercadinho']), between(14, 85), date);
      if (chance(weekend ? 0.45 : 0.16)) add('Restaurantes', 'EXPENSE', pick(['Almoço', 'iFood', 'Pizza', 'Café', 'Jantar fora', 'Hambúrguer']), between(22, weekend ? 140 : 70), date, 'nubank');
      if (!weekend && chance(0.3)) {
        const what = pick(['Uber', '99', 'Metrô', 'Estacionamento']);
        add('Transporte', 'EXPENSE', what, between(9, 48), date, what === 'Metrô' ? undefined : 'nubank');
      }
      if (chance(0.06)) add('Transporte', 'EXPENSE', 'Combustível', between(180, 260), date, 'inter');
      if (weekend && chance(0.28)) add('Lazer', 'EXPENSE', pick(['Cinema', 'Show', 'Bar', 'Passeio', 'Jogo']), between(35, 220), date, 'nubank');
      if (chance(0.05)) add('Saúde', 'EXPENSE', pick(['Farmácia', 'Consulta', 'Exame']), between(28, 260), date);
      if (chance(0.07)) add('Compras', 'EXPENSE', pick(['Roupa', 'Eletrônico', 'Casa', 'Presente', 'Livro']), between(45, 420), date, 'nubank');
    }
    if (isDecember) add('Compras', 'EXPENSE', 'Presentes de Natal', 1_350_00, at(20), 'nubank', 3);
  }

  // Compras parceladas recentes (as parcelas futuras aparecem nas próximas faturas).
  const m = today.slice(0, 7);
  add2(out, today, { category: 'Compras', kind: 'EXPENSE', description: 'Notebook', amountCents: 4_200_00, date: `${addMonths(m, -4)}-12`, card: 'nubank', installments: 10 });
  add2(out, today, { category: 'Compras', kind: 'EXPENSE', description: 'Geladeira', amountCents: 3_000_00, date: `${addMonths(m, -1)}-21`, card: 'inter', installments: 6 });
  return out;
}

function add2(out: Draft[], today: string, d: Draft) {
  if (d.date <= today) out.push(d);
}

async function main() {
  // Conta com senha pública não pode nascer num servidor aberto.
  if (env.isProduction && !env.demoEnabled) {
    throw new Error('Seed da conta demo recusado em produção (NODE_ENV=production). Use ENABLE_DEMO=true só se souber o que está fazendo.');
  }
  const prisma = createPrismaClient();
  await configureDatabase(prisma);
  const today = todayIn(env.timezone);

  // Recria a conta demo do zero (cascade remove categorias e lançamentos).
  await prisma.user.deleteMany({ where: { email: DEMO_EMAIL } });

  const user = await prisma.user.create({
    data: {
      name: 'Gabriel Demo',
      email: DEMO_EMAIL,
      passwordHash: await hashPassword(DEMO_PASSWORD),
      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
    },
  });

  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((c, position) => ({
      ...c,
      position,
      userId: user.id,
      budgetCents: c.kind === 'EXPENSE' ? (BUDGETS[c.name] ?? null) : null,
    })),
  });
  const categories = await prisma.category.findMany({ where: { userId: user.id } });
  const idFor = (name: string, kind: string) => {
    const found = categories.find((c) => c.name === name && c.kind === kind);
    if (!found) throw new Error(`Categoria ausente no seed: ${name}/${kind}`);
    return found.id;
  };

  const cards = {} as Record<CardKey, { id: string; closingDay: number; dueDay: number }>;
  for (const [key, c] of Object.entries(CARDS) as [CardKey, (typeof CARDS)[CardKey]][]) {
    cards[key] = await prisma.card.create({ data: { ...c, userId: user.id }, select: { id: true, closingDay: true, dueDay: true } });
  }

  // Forma de pagamento (só fora do cartão) e observação, por descrição: fixo,
  // sem consumir o gerador pseudoaleatório (os valores da demo não mudam).
  const METHOD: Record<string, string> = {
    Salário: 'TRANSFERENCIA',
    '13º salário': 'TRANSFERENCIA',
    'Freela landing page': 'PIX',
    'Freela consultoria': 'PIX',
    'Venda usado': 'PIX',
    Aluguel: 'TRANSFERENCIA',
    Condomínio: 'BOLETO',
    'Conta de luz': 'BOLETO',
    Internet: 'BOLETO',
    Academia: 'DEBITO',
    'Curso online': 'PIX',
    Padaria: 'DINHEIRO',
    Hortifruti: 'PIX',
    Açougue: 'DEBITO',
    Mercadinho: 'PIX',
    Metrô: 'DEBITO',
    Farmácia: 'PIX',
    Consulta: 'PIX',
    Exame: 'BOLETO',
  };
  const NOTE: Record<string, string> = {
    Notebook: 'Para o trabalho. Nota fiscal e garantia na pasta azul.',
    Geladeira: 'Garantia estendida de 1 ano incluída no valor.',
    'Presentes de Natal': 'Família e amigo secreto do trabalho.',
    Aluguel: 'Transferência para a imobiliária, até o dia 10.',
  };

  // Mesma lógica de fatura/parcelas da API (lib/statements), para o seed não divergir do app.
  const rows: {
    userId: string;
    categoryId: string;
    description: string;
    amountCents: number;
    date: string;
    cardId: string | null;
    statement: string | null;
    installmentGroup?: string;
    installmentIndex?: number;
    installmentCount?: number;
    paymentMethod: string | null;
    note: string | null;
  }[] = [];
  for (const d of generate(today)) {
    const card = d.card ? cards[d.card] : null;
    const base = {
      userId: user.id,
      categoryId: idFor(d.category, d.kind),
      description: d.description,
      paymentMethod: card ? null : (METHOD[d.description] ?? null),
      note: NOTE[d.description] ?? null,
    };
    if (card && d.installments) {
      const group = randomUUID();
      splitInstallments(d.amountCents, d.installments).forEach((amountCents, i) => {
        const date = addMonthsToDate(d.date, i);
        rows.push({ ...base, amountCents, date, cardId: card.id, statement: statementFor(date, card), installmentGroup: group, installmentIndex: i + 1, installmentCount: d.installments });
      });
    } else {
      rows.push({ ...base, amountCents: d.amountCents, date: d.date, cardId: card?.id ?? null, statement: card ? statementFor(d.date, card) : null });
    }
  }
  await prisma.transaction.createMany({ data: rows });

  // Faturas: toda fatura que já venceu foi paga no dia do vencimento.
  // As que ainda não venceram ficam em aberto (é o que aparece para pagar).
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (!r.cardId || !r.statement) continue;
    const k = `${r.cardId}|${r.statement}`;
    totals.set(k, (totals.get(k) ?? 0) + r.amountCents);
  }
  const payments = [];
  for (const [k, amountCents] of totals) {
    const [cardId, statement] = k.split('|') as [string, string];
    const card = Object.values(cards).find((c) => c.id === cardId)!;
    const due = dueDate(card, statement);
    if (due < today) payments.push({ userId: user.id, cardId, statement, amountCents, date: due });
  }
  await prisma.cardPayment.createMany({ data: payments });

  console.log(`[seed] ${rows.length} lançamentos, 2 cartões e ${payments.length} faturas pagas até ${today}.`);
  console.log(`[seed] Entre com ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('[seed] falhou:', err);
  process.exit(1);
});
