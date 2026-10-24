import { createHash } from 'node:crypto';
import { prisma } from '../config/database';

/**
 * Bloqueio de login por e-mail: 3 senhas erradas seguidas bloqueiam o acesso
 * a esse e-mail por 15 min; reincidência sobe para 1 h e depois 24 h. Um
 * login certo zera tudo. Se o último bloqueio terminou há mais de 24 h, a
 * escada recomeça do primeiro degrau.
 *
 * Decisões:
 *  - A chave é o HASH do e-mail, exista a conta ou não. Bloquear só contas
 *    reais revelaria quais e-mails estão cadastrados ("este e-mail bloqueou?
 *    então existe").
 *  - Temporário, não permanente: não há recuperação por e-mail no Nodus, então
 *    um bloqueio permanente deixaria qualquer pessoa que saiba o seu e-mail te
 *    trancar para sempre com 3 senhas erradas.
 *  - A tentativa é RESERVADA antes de conferir a senha, num único UPSERT
 *    atômico. Conferir primeiro e contar depois deixaria 100 requisições em
 *    paralelo testarem 100 senhas antes do contador chegar a 3. No Postgres,
 *    INSERT ... ON CONFLICT trava a linha: duas requisições nunca leem o
 *    mesmo valor do contador.
 */

export const MAX_LOGIN_ATTEMPTS = 3;
/** Erros mais antigos que isso não contam mais para o bloqueio. */
export const FAILURE_WINDOW_MS = 15 * 60_000;
export const LOCK_STEPS_MS = [15 * 60_000, 60 * 60_000, 24 * 60 * 60_000] as const;
/** Sem bloqueio por esse tempo, a escada volta ao primeiro degrau. */
export const LEVEL_DECAY_MS = 24 * 60 * 60_000;

export function throttleKey(email: string): string {
  return createHash('sha256').update(`login:${email.trim().toLowerCase()}`).digest('hex');
}

export type Reservation = { ok: true; attempt: number } | { ok: false; retryAfterMs: number };
export type FailureResult = { locked: false; remaining: number } | { locked: true; retryAfterMs: number };

const num = (v: unknown): number => (typeof v === 'bigint' ? Number(v) : Number(v ?? 0));

/** Reserva uma tentativa. `ok: false` = bloqueado agora (não confira a senha). */
export async function reserveAttempt(key: string, now: number = Date.now()): Promise<Reservation> {
  // BigInt nos parâmetros: o epoch em ms não cabe em int4, e as colunas são BIGINT.
  const nowMs = BigInt(now);
  const windowStart = BigInt(now - FAILURE_WINDOW_MS);
  const rows = await prisma.$queryRaw<{ failures: number | bigint }[]>`
    INSERT INTO "login_throttle" AS t ("key", "failures", "level", "lastAttemptAt", "lockedUntil")
    VALUES (${key}, 1, 0, ${nowMs}, NULL)
    ON CONFLICT ("key") DO UPDATE SET
      "failures" = CASE
        WHEN t."lastAttemptAt" IS NULL OR t."lastAttemptAt" < ${windowStart} THEN 1
        ELSE t."failures" + 1
      END,
      "lastAttemptAt" = ${nowMs}
    WHERE t."lockedUntil" IS NULL OR t."lockedUntil" <= ${nowMs}
    RETURNING "failures"`;

  const row = rows[0];
  if (!row) {
    // O UPSERT não atualizou: ainda está bloqueado.
    const lock = await prisma.loginThrottle.findUnique({ where: { key }, select: { lockedUntil: true } });
    return { ok: false, retryAfterMs: Math.max(1000, num(lock?.lockedUntil) - now) };
  }

  const attempt = num(row.failures);
  // Só acontece com requisições simultâneas: outra já está usando a última
  // tentativa e vai decidir o bloqueio. Recusa sem conferir a senha.
  if (attempt > MAX_LOGIN_ATTEMPTS) return { ok: false, retryAfterMs: 60_000 };

  if (Math.random() < 0.02) void cleanup(now).catch(() => undefined);
  return { ok: true, attempt };
}

/** Senha errada na tentativa `attempt`. Na 3ª, aplica o bloqueio. */
export async function recordFailure(key: string, attempt: number, now: number = Date.now()): Promise<FailureResult> {
  if (attempt < MAX_LOGIN_ATTEMPTS) return { locked: false, remaining: MAX_LOGIN_ATTEMPTS - attempt };

  const current = await prisma.loginThrottle.findUnique({ where: { key }, select: { level: true, lockedUntil: true } });
  const lastLockEnd = current?.lockedUntil == null ? null : num(current.lockedUntil);
  const previousLevel = lastLockEnd !== null && lastLockEnd < now - LEVEL_DECAY_MS ? 0 : (current?.level ?? 0);
  const level = Math.min(previousLevel + 1, LOCK_STEPS_MS.length);
  const duration = LOCK_STEPS_MS[level - 1]!;

  await prisma.loginThrottle.update({
    where: { key },
    data: { level, failures: 0, lockedUntil: BigInt(now + duration) },
  });
  return { locked: true, retryAfterMs: duration };
}

export async function recordSuccess(key: string): Promise<void> {
  await prisma.loginThrottle.deleteMany({ where: { key } });
}

/** Desbloqueio manual (script `user:unlock`). */
export async function unlock(email: string): Promise<boolean> {
  const { count } = await prisma.loginThrottle.deleteMany({ where: { key: throttleKey(email) } });
  return count > 0;
}

/** Remove registros sem relevância (sem tentativa nem bloqueio nas últimas 24 h). */
async function cleanup(now: number): Promise<void> {
  const cutoff = BigInt(now - LEVEL_DECAY_MS);
  await prisma.loginThrottle.deleteMany({
    where: {
      AND: [
        { OR: [{ lockedUntil: null }, { lockedUntil: { lt: cutoff } }] },
        { OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lt: cutoff } }] },
      ],
    },
  });
}

/** "15 minutos", "1 hora", "24 horas" — para a mensagem ao usuário. */
export function describeDuration(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
  const hours = Math.ceil(minutes / 60);
  return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
}
