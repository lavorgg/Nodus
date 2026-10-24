import { existsSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

/**
 * Postgres de verdade, sem instalar nada: os binários oficiais vêm do npm
 * (pacote embedded-postgres, um por sistema operacional). Usado pelo
 * `npm run db:local` (desenvolvimento) e pelos testes.
 */
export interface LocalPostgres {
  url: string;
  stop: () => Promise<void>;
}

export async function startEmbeddedPostgres(options: {
  dataDir: string;
  port: number;
  database: string;
  persistent: boolean;
  /** Apaga e recria o banco (testes). */
  fresh?: boolean;
}): Promise<LocalPostgres> {
  const dataDir = path.resolve(options.dataDir);
  const server = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'nodus',
    password: 'nodus',
    port: options.port,
    persistent: options.persistent,
    // O Postgres se recusa a rodar como root (Linux/containers): cria um usuário próprio.
    createPostgresUser: typeof process.getuid === 'function' && process.getuid() === 0,
    onLog: () => undefined,
    onError: (message) => {
      const text = String(message).trim();
      if (text && !/^(LOG|DEBUG)/.test(text)) console.error(`[postgres] ${text}`);
    },
  });

  if (!existsSync(path.join(dataDir, 'PG_VERSION'))) await server.initialise();
  await server.start();

  const admin = new pg.Client({ host: 'localhost', port: options.port, user: 'nodus', password: 'nodus', database: 'postgres' });
  await admin.connect();
  try {
    if (options.fresh) await admin.query(`DROP DATABASE IF EXISTS "${options.database}" WITH (FORCE)`);
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [options.database]);
    if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${options.database}"`);
  } finally {
    await admin.end();
  }

  return {
    url: `postgresql://nodus:nodus@localhost:${options.port}/${options.database}`,
    stop: () => server.stop(),
  };
}
