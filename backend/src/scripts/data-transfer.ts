/**
 * Levar dados para o Postgres e fazer backup.
 *
 *   npm run db:import-sqlite -- prisma/dev.db    copia um banco SQLite do Nodus (v2, v3, v3.1 ou v3.2)
 *   npm run db:export -- backup.json             backup completo em JSON (inclui hashes de senha!)
 *   npm run db:import -- backup.json             restaura um backup num banco VAZIO
 *
 * O destino é sempre DATABASE_URL. Para enviar ao Neon, rode na sua máquina com
 * a URL DIRETA (sem "-pooler") do painel:
 *   DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" npm run db:import-sqlite -- prisma/dev.db
 *   (PowerShell: $env:DATABASE_URL="..."; npm run db:import-sqlite -- prisma\dev.db)
 *
 * Segurança: só importa num banco SEM usuários (nunca mistura nem sobrescreve),
 * tudo numa transação (ou entra tudo, ou nada), e no fim confere quantidade de
 * linhas e soma dos valores entre origem e destino.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { prisma } from '../config/database';

type Row = Record<string, unknown>;
interface Dump {
  format: 'nodus-backup';
  version: 1;
  exportedAt: string;
  users: Row[];
  categories: Row[];
  cards: Row[];
  transactions: Row[];
  cardPayments: Row[];
  // v4.4; backups anteriores não têm (contam como listas vazias).
  loans?: Row[];
  loanRepayments?: Row[];
}

const TABLES = ['users', 'categories', 'cards', 'transactions', 'cardPayments', 'loans', 'loanRepayments'] as const;
type Table = (typeof TABLES)[number];

const DATE_FIELDS = new Set(['createdAt', 'updatedAt', 'termsAcceptedAt']);

/** SQLite guarda DateTime como texto ISO (ou "AAAA-MM-DD HH:MM:SS" em UTC) ou epoch. */
function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' || typeof value === 'bigint') return new Date(Number(value));
  const text = String(value);
  if (/^\d+$/.test(text)) return new Date(Number(text));
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(text) && !/[zZ+]/.test(text.slice(19)) ? `${text.replace(' ', 'T')}Z` : text;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error(`Data inválida no banco de origem: ${text}`);
  return date;
}

function normalize(table: Table, row: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (DATE_FIELDS.has(key)) out[key] = toDate(value);
    else if (typeof value === 'bigint') out[key] = Number(value);
    else out[key] = value;
  }
  if (table === 'users') {
    out.sessionVersion = Number(out.sessionVersion ?? 0);
    out.termsAcceptedAt ??= null;
    out.termsVersion ??= null;
  }
  return out;
}

const sum = (rows: Row[]) => rows.reduce((acc, r) => acc + Number(r.amountCents ?? 0), 0);

async function readSqlite(file: string): Promise<Dump> {
  // Só no desenvolvimento (devDependency): o driver SQLite não vai para produção.
  const { createClient } = await import('@libsql/client');
  const client = createClient({ url: `file:${path.resolve(file).replace(/\\/g, '/')}` });
  try {
    const tables = new Set(
      (await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map((r) => String(r.name)),
    );
    if (!tables.has('users')) throw new Error(`${file} não parece um banco do Nodus (não há tabela "users").`);
    const all = async (name: string) =>
      tables.has(name) ? (await client.execute(`SELECT * FROM "${name}"`)).rows.map((r) => ({ ...r }) as Row) : [];
    return {
      format: 'nodus-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      users: await all('users'),
      categories: await all('categories'),
      cards: await all('cards'), // não existe antes da v3
      transactions: await all('transactions'),
      cardPayments: await all('card_payments'),
      loans: [], // empréstimos não existiam no SQLite
      loanRepayments: [],
    };
  } finally {
    client.close();
  }
}

async function readPostgres(): Promise<Dump> {
  const [users, categories, cards, transactions, cardPayments, loans, loanRepayments] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.category.findMany(),
    prisma.card.findMany(),
    prisma.transaction.findMany(),
    prisma.cardPayment.findMany(),
    prisma.loan.findMany(),
    prisma.loanRepayment.findMany(),
  ]);
  return {
    format: 'nodus-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    users,
    categories,
    cards,
    transactions,
    cardPayments,
    loans,
    loanRepayments,
  };
}

async function writePostgres(source: Dump, origin: string): Promise<void> {
  const existing = await prisma.user.count();
  if (existing > 0) {
    throw new Error(
      `O banco de destino já tem ${existing} conta(s). Por segurança, a importação só roda num banco vazio ` +
        '(recém-migrado). Use um banco novo ou apague as contas antes.',
    );
  }

  const rowsOf = (t: Table): Row[] => source[t] ?? [];
  const data = Object.fromEntries(TABLES.map((t) => [t, rowsOf(t).map((r) => normalize(t, r))])) as Record<Table, Row[]>;
  // Lançamentos antigos (antes da v3) não têm colunas de cartão: o Prisma usa null.
  const chunk = <T>(rows: T[], size = 500) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, i * size + size));

  await prisma.$transaction(
    async (tx) => {
      for (const part of chunk(data.users)) await tx.user.createMany({ data: part as never });
      for (const part of chunk(data.categories)) await tx.category.createMany({ data: part as never });
      for (const part of chunk(data.cards)) await tx.card.createMany({ data: part as never });
      for (const part of chunk(data.transactions)) await tx.transaction.createMany({ data: part as never });
      for (const part of chunk(data.cardPayments)) await tx.cardPayment.createMany({ data: part as never });
      // Depois dos lançamentos: o empréstimo pode apontar para a despesa da baixa.
      for (const part of chunk(data.loans)) await tx.loan.createMany({ data: part as never });
      for (const part of chunk(data.loanRepayments)) await tx.loanRepayment.createMany({ data: part as never });
    },
    { timeout: 120_000, maxWait: 30_000 },
  );

  // Conferência: mesma quantidade e mesma soma em centavos dos dois lados.
  const after = await readPostgres();
  const lines: string[] = [];
  let ok = true;
  for (const t of TABLES) {
    const a = rowsOf(t).length;
    const b = (after[t] ?? []).length;
    const money = t === 'transactions' || t === 'cardPayments' || t === 'loans' || t === 'loanRepayments';
    const sameSum = !money || sum(rowsOf(t)) === sum(after[t] ?? []);
    if (a !== b || !sameSum) ok = false;
    lines.push(`  ${t.padEnd(14)} ${String(a).padStart(6)} → ${String(b).padStart(6)}${money ? `   soma ${sum(after[t] ?? [])} centavos${sameSum ? '' : ' (DIFERENTE!)'}` : ''}`);
  }
  console.log(`[dados] origem: ${origin}\n${lines.join('\n')}`);
  if (!ok) throw new Error('A conferência falhou: quantidades ou somas diferentes. Nada deve ser usado até investigar.');
  console.log('[dados] importação conferida: quantidades e somas batem.');
}

async function main() {
  const [command, file] = process.argv.slice(2);
  switch (command) {
    case 'import-sqlite': {
      if (!file) throw new Error('Informe o arquivo: npm run db:import-sqlite -- prisma/dev.db');
      await writePostgres(await readSqlite(file), file);
      return;
    }
    case 'export': {
      const target = file ?? `nodus-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const dump = await readPostgres();
      writeFileSync(target, JSON.stringify(dump, (_k, v) => (typeof v === 'bigint' ? Number(v) : v), 2));
      console.log(`[dados] backup salvo em ${target}: ${dump.users.length} conta(s), ${dump.transactions.length} lançamento(s).`);
      console.log('[dados] ATENÇÃO: o arquivo tem os dados financeiros e os hashes de senha de todas as contas. Guarde como segredo.');
      return;
    }
    case 'import': {
      if (!file) throw new Error('Informe o arquivo: npm run db:import -- backup.json');
      const dump = JSON.parse(readFileSync(file, 'utf8')) as Dump;
      if (dump.format !== 'nodus-backup') throw new Error(`${file} não é um backup do Nodus (npm run db:export).`);
      await writePostgres(dump, file);
      return;
    }
    default:
      throw new Error('Comandos: import-sqlite <dev.db> | export [backup.json] | import <backup.json>');
  }
}

main()
  .catch((err: unknown) => {
    console.error(`[dados] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
