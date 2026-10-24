/**
 * Deixa o banco local pronto, sem perguntar nada (usado pelo iniciar-nodus.cmd):
 *
 *   npm run db:bootstrap
 *
 * 1. aplica as migrações (prisma migrate deploy);
 * 2. se o banco NÃO tem nenhuma conta:
 *    - existe prisma/dev.db (o SQLite das versões antigas)? copia os dados dele;
 *    - senão, cria a conta de demonstração.
 * 3. se já tem contas, não mexe em nada.
 *
 * Decide olhando o banco de verdade, não um arquivo-marcador: se a pasta de
 * dados mudar de lugar ou for apagada, o próximo início refaz o certo.
 */
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import pg from 'pg';
import { createPrismaClient } from '../src/config/database';
import { env } from '../src/config/env';

const run = (cmd: string) => execSync(cmd, { stdio: 'inherit' });

/** A porta abre um instante antes de o banco `nodus` existir: espera até 60 s. */
async function waitForDatabase() {
  for (let attempt = 1; ; attempt += 1) {
    const client = new pg.Client({ connectionString: env.databaseUrl });
    try {
      await client.connect();
      await client.end();
      return;
    } catch (err) {
      await client.end().catch(() => undefined);
      if (attempt >= 30) throw new Error(`o banco não respondeu (${err instanceof Error ? err.message : err}). O npm run db:local está ligado?`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function main() {
  await waitForDatabase();
  run('npx prisma migrate deploy');

  const prisma = createPrismaClient();
  const users = await prisma.user.count().finally(() => prisma.$disconnect());
  if (users > 0) {
    console.log(`[db:bootstrap] banco pronto (${users} conta(s)).`);
    return;
  }
  if (existsSync('prisma/dev.db')) {
    console.log('[db:bootstrap] banco vazio e encontrei prisma/dev.db: copiando seus dados para o Postgres...');
    run('npx tsx src/scripts/data-transfer.ts import-sqlite prisma/dev.db');
    console.log('[db:bootstrap] o arquivo prisma/dev.db foi mantido como cópia de segurança.');
  } else {
    console.log('[db:bootstrap] banco vazio: criando a conta de demonstração...');
    run('npx tsx prisma/seed.ts');
  }
}

main().catch((err: unknown) => {
  console.error(`[db:bootstrap] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
