import { rmSync } from 'node:fs';
import path from 'node:path';
import { startEmbeddedPostgres, type LocalPostgres } from '../scripts/embedded-pg';
import { applyMigrations } from './helpers/apply-migrations';

/**
 * Roda UMA vez, antes de qualquer arquivo de teste importar o app: sobe um
 * Postgres de verdade (embutido, porta 54329) e cria o banco de teste do zero
 * com as migrations versionadas. A URL fixa está no vitest.config.mts.
 */
const tmpDir = path.resolve(__dirname, '.tmp');
let db: LocalPostgres | undefined;

export async function setup() {
  rmSync(tmpDir, { recursive: true, force: true });
  db = await startEmbeddedPostgres({ dataDir: path.join(tmpDir, 'pg'), port: 54329, database: 'nodus_test', persistent: false, fresh: true });
  await applyMigrations(db.url);
}

export async function teardown() {
  await db?.stop();
  rmSync(tmpDir, { recursive: true, force: true });
}
