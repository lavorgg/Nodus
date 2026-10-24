import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client';
import { env } from './env';

/**
 * Prisma 7 + driver `pg` (JS puro: nada para compilar na instalação, roda
 * igual no Windows, no Docker e nas Vercel Functions).
 *
 * Pool pequeno de propósito: em serverless cada instância tem o seu pool, e o
 * limite de conexões do banco é dividido entre todas. Na Vercel, aponte
 * DATABASE_URL para a URL COM pooler do Neon (PgBouncer), e o
 * attachDatabasePool fecha as conexões ociosas antes de a instância ser
 * suspensa — sem isso elas ficariam penduradas até o banco derrubá-las.
 */
export function createPool(url: string = env.databaseUrl): Pool {
  const pool = new Pool({
    connectionString: url,
    max: env.dbPoolMax,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000, // o Neon gratuito "acorda" em ~1 s depois de 5 min parado
  });
  // Uma conexão que cai (banco reiniciado, rede) não pode derrubar o processo.
  pool.on('error', (err) => console.error('[nodus] conexão do pool perdida:', err.message));
  if (process.env.VERCEL) attachDatabasePool(pool);
  return pool;
}

export function createPrismaClient(url: string = env.databaseUrl): PrismaClient {
  // disposeExternalPool: $disconnect() fecha o pool (scripts e desligamento terminam na hora).
  return new PrismaClient({ adapter: new PrismaPg(createPool(url), { disposeExternalPool: true }) });
}

export const prisma = createPrismaClient();

/** Falha rápida no boot: melhor não subir do que subir sem banco. */
export async function configureDatabase(client: PrismaClient = prisma): Promise<void> {
  await client.$queryRaw`SELECT 1`;
}
