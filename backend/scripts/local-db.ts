/**
 * Postgres local para desenvolvimento, sem instalar Postgres nem Docker:
 *
 *   npm run db:local      (deixe esta janela aberta; Ctrl+C desliga)
 *
 * Porta 5433, para não brigar com um Postgres que já esteja instalado na 5432.
 * A API usa este banco quando DATABASE_URL não está definida (fora de produção).
 * Cria dois bancos: `nodus` (seus dados) e `nodus_shadow` (descartável, usado
 * pelo Prisma para conferir e gerar migrações).
 *
 * ONDE FICAM OS DADOS: fora da pasta do projeto, de propósito:
 *   Windows: %LOCALAPPDATA%\Nodus\pgdata    macOS/Linux: ~/.local/share/nodus/pgdata
 * Projetos costumam morar em pastas sincronizadas (OneDrive, Dropbox, iCloud).
 * Sincronizar os arquivos de um banco ligado pode corrompê-lo, e mandaria os
 * dados financeiros para a nuvem. NODUS_PGDATA=<pasta> escolhe outro lugar.
 */
import { existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { LOCAL_DATABASE_URL, LOCAL_DB_PORT } from '../src/config/database-url';
import { startEmbeddedPostgres } from './embedded-pg';

const SYNCED = /onedrive|dropbox|google ?drive|icloud|mega/i;

export function defaultDataDir(): string {
  const base =
    process.platform === 'win32'
      ? (process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'))
      : path.join(os.homedir(), '.local', 'share');
  return path.join(base, process.platform === 'win32' ? 'Nodus' : 'nodus', 'pgdata');
}

function resolveDataDir(): string {
  if (process.env.NODUS_PGDATA) return path.resolve(process.env.NODUS_PGDATA);
  // Versão anterior guardava em backend/.pgdata. Se já existe, continua usando
  // (para não "sumir" com dados), mas avisa quando é pasta sincronizada.
  const legacy = path.resolve('.pgdata');
  if (existsSync(path.join(legacy, 'PG_VERSION'))) {
    if (SYNCED.test(legacy)) {
      console.warn('[db:local] ATENÇÃO: os dados estão numa pasta sincronizada:');
      console.warn(`           ${legacy}`);
      console.warn('           Isso pode corromper o banco e envia seus dados para a nuvem. Para mover:');
      console.warn('           1) Ctrl+C aqui   2) mova a pasta .pgdata para:');
      console.warn(`              ${defaultDataDir()}`);
      console.warn('           3) rode npm run db:local de novo.');
    }
    return legacy;
  }
  return defaultDataDir();
}

async function main() {
  const dataDir = resolveDataDir();
  mkdirSync(path.dirname(dataDir), { recursive: true });
  console.log('[db:local] iniciando o Postgres embutido (a primeira vez demora alguns segundos)...');
  console.log(`[db:local] dados em: ${dataDir}`);
  const db = await startEmbeddedPostgres({ dataDir, port: LOCAL_DB_PORT, database: 'nodus', persistent: true });

  const admin = new pg.Client({ connectionString: db.url.replace(/\/nodus$/, '/postgres') });
  await admin.connect();
  const shadow = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'nodus_shadow'");
  if (shadow.rowCount === 0) await admin.query('CREATE DATABASE "nodus_shadow"');
  await admin.end();

  console.log(`[db:local] pronto: ${LOCAL_DATABASE_URL}`);
  console.log('[db:local] na primeira vez, rode em outro terminal: npm run db:bootstrap');
  console.log('[db:local] Ctrl+C para desligar.');

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log('\n[db:local] desligando...');
    await db.stop().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  setInterval(() => undefined, 1 << 30); // mantém o processo vivo
}

if (require.main === module) {
  main().catch((err: unknown) => {
    const message =
      err instanceof Error && err.message ? err.message : typeof err === 'string' ? err : JSON.stringify(err) || 'erro desconhecido';
    console.error(`[db:local] falhou: ${message}`);
    if (/EADDRINUSE|already in use|5433|undefined|\{\}/.test(message)) {
      console.error('[db:local] A porta 5433 está ocupada: talvez o banco já esteja rodando em outra janela.');
    }
    process.exit(1);
  });
}
