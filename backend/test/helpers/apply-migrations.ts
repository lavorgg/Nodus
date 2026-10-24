import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

/**
 * Aplica as migrations SQL versionadas direto no Postgres de teste. Os testes
 * exercitam exatamente o SQL que `prisma migrate deploy` roda em produção,
 * sem depender do motor de migrações do Prisma (que baixa um binário).
 */
export async function applyMigrations(url: string): Promise<void> {
  const dir = path.resolve(__dirname, '../../prisma/migrations');
  const folders = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    for (const folder of folders) {
      await client.query(readFileSync(path.join(dir, folder, 'migration.sql'), 'utf8'));
    }
  } finally {
    await client.end();
  }
}

// Permite rodar como script: `tsx test/helpers/apply-migrations.ts postgresql://...`
if (require.main === module) {
  const target = process.argv[2];
  if (!target) throw new Error('Informe a URL do banco, ex.: postgresql://nodus:nodus@localhost:5433/nodus');
  applyMigrations(target).then(() => console.log(`[migrations] aplicadas em ${target.replace(/:[^:@/]+@/, ':***@')}`));
}
