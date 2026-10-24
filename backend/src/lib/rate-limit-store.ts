import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';
import { prisma } from '../config/database';

/**
 * Contadores do express-rate-limit guardados no banco, não na memória.
 *
 * Na memória, cada processo tem o seu contador: em serverless (várias
 * instâncias que nascem e morrem) ou com mais de uma réplica, o limite real
 * vira "N × número de instâncias" e zera a cada cold start. Só as rotas de
 * autenticação usam esta store — são poucas requisições, e é onde o limite
 * precisa valer de verdade. O limite geral da API fica em memória (barato).
 *
 * Cada incremento é um INSERT ... ON CONFLICT atômico com RETURNING: sem
 * condição de corrida.
 */
export class PrismaRateLimitStore implements Store {
  windowMs = 60_000;
  localKeys = false;

  constructor(public readonly prefix: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return `${this.prefix}:${key}`;
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const row = await prisma.rateLimitHit.findUnique({ where: { key: this.key(key) } });
    if (!row || Number(row.resetAt) <= Date.now()) return undefined;
    return { totalHits: row.hits, resetTime: new Date(Number(row.resetAt)) };
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const now = Date.now();
    const resetAt = now + this.windowMs;
    // t."..." = valores ANTIGOS da linha; BigInt porque as colunas são BIGINT (ms).
    const nowMs = BigInt(now);
    const resetMs = BigInt(resetAt);
    const rows = await prisma.$queryRaw<{ hits: number | bigint; resetAt: number | bigint }[]>`
      INSERT INTO "rate_limit_hits" AS t ("key", "hits", "resetAt") VALUES (${this.key(key)}, 1, ${resetMs})
      ON CONFLICT ("key") DO UPDATE SET
        "hits" = CASE WHEN t."resetAt" <= ${nowMs} THEN 1 ELSE t."hits" + 1 END,
        "resetAt" = CASE WHEN t."resetAt" <= ${nowMs} THEN ${resetMs} ELSE t."resetAt" END
      RETURNING "hits", "resetAt"`;

    if (Math.random() < 0.01) {
      void prisma.rateLimitHit.deleteMany({ where: { resetAt: { lte: BigInt(now) } } }).catch(() => undefined);
    }
    const row = rows[0]!;
    return { totalHits: Number(row.hits), resetTime: new Date(Number(row.resetAt)) };
  }

  async decrement(key: string): Promise<void> {
    await prisma.$executeRaw`UPDATE "rate_limit_hits" SET "hits" = GREATEST("hits" - 1, 0) WHERE "key" = ${this.key(key)}`;
  }

  async resetKey(key: string): Promise<void> {
    await prisma.rateLimitHit.deleteMany({ where: { key: this.key(key) } });
  }
}
