/**
 * URLs do Postgres.
 *
 * - LOCAL_DATABASE_URL: o Postgres embutido de desenvolvimento (`npm run db:local`),
 *   usado quando DATABASE_URL não está definida fora de produção.
 * - LOCAL_SHADOW_DATABASE_URL: banco "sombra" descartável no mesmo servidor local.
 *   O Prisma o apaga e recria para conferir migrações (`npm run db:check`) e
 *   gerar migrações novas (`npm run db:migrate:dev`). Nunca guarda dados.
 * - migrationUrl(): a CLI do Prisma (migrate/studio) precisa da conexão DIRETA.
 *   O pooler do Neon (PgBouncer em modo transação) não aceita o que o migrate
 *   usa (advisory locks, prepared statements). A integração Neon da Vercel cria
 *   as duas: DATABASE_URL (com pooler) e DATABASE_URL_UNPOOLED (direta).
 */
export const LOCAL_DB_PORT = 5433;
export const LOCAL_DATABASE_URL = `postgresql://nodus:nodus@localhost:${LOCAL_DB_PORT}/nodus`;
export const LOCAL_SHADOW_DATABASE_URL = `postgresql://nodus:nodus@localhost:${LOCAL_DB_PORT}/nodus_shadow`;

export function migrationUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.DATABASE_URL_UNPOOLED || env.DIRECT_URL || env.DATABASE_URL || LOCAL_DATABASE_URL;
}

/** Só a CLI usa (db:check, migrate dev). `migrate deploy`, o da Vercel, não precisa de sombra. */
export function shadowUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.SHADOW_DATABASE_URL || LOCAL_SHADOW_DATABASE_URL;
}
