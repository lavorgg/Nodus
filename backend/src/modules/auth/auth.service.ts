import { timingSafeEqual } from 'node:crypto';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { AppError, conflict, forbidden, notFound } from '../../lib/errors';
import { TERMS_VERSION } from '../../lib/legal';
import {
  describeDuration,
  MAX_LOGIN_ATTEMPTS,
  recordFailure,
  recordSuccess,
  reserveAttempt,
  throttleKey,
} from '../../lib/login-throttle';
import { DUMMY_HASH, hashPassword, passwordProblem, verifyPassword } from '../../lib/password';
import { DEFAULT_CATEGORIES } from '../categories/defaults';
import type { ChangePasswordInput, LoginInput, RegisterInput } from './auth.schema';

const publicUser = { id: true, name: true, email: true, createdAt: true } as const;

function lockedError(retryAfterMs: number, justLocked: boolean): AppError {
  const wait = describeDuration(retryAfterMs);
  const message = justLocked
    ? `${MAX_LOGIN_ATTEMPTS} tentativas erradas. Por segurança, o acesso a este e-mail ficou bloqueado por ${wait}.`
    : `Acesso a este e-mail bloqueado por excesso de tentativas. Tente de novo em ${wait}.`;
  return new AppError(429, message, 'ACCOUNT_LOCKED', Math.ceil(retryAfterMs / 1000));
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Confere a senha passando pelo bloqueio de tentativas. Usado no login, na
 * troca de senha e na exclusão da conta: os três são "provar que sabe a
 * senha", e um invasor com a sessão roubada não pode usá-los para chutar.
 */
async function checkPasswordThrottled(
  email: string,
  password: string,
  hash: string | undefined,
): Promise<{ ok: true } | { ok: false; remaining: number }> {
  const key = throttleKey(email);
  const reservation = await reserveAttempt(key);
  if (!reservation.ok) throw lockedError(reservation.retryAfterMs, false);

  // Compara contra um hash fictício quando o e-mail não existe, para o tempo
  // de resposta não denunciar quais e-mails estão cadastrados.
  const valid = await verifyPassword(password, hash ?? DUMMY_HASH);
  if (valid && hash) {
    await recordSuccess(key);
    return { ok: true };
  }

  const result = await recordFailure(key, reservation.attempt);
  if (result.locked) throw lockedError(result.retryAfterMs, true);
  return { ok: false, remaining: result.remaining };
}

function attemptsLeft(remaining: number): string {
  return remaining === 1
    ? 'Resta 1 tentativa antes do bloqueio temporário.'
    : `Restam ${remaining} tentativas antes do bloqueio temporário.`;
}

export const authService = {
  config() {
    return {
      registration: env.registrationMode,
      demo: env.demoEnabled,
      termsVersion: TERMS_VERSION,
    };
  },

  async register(input: RegisterInput) {
    if (input.website) throw new AppError(422, 'Não foi possível concluir o cadastro.', 'REJECTED');

    if (env.registrationMode === 'closed') {
      throw forbidden('O cadastro de novas contas está fechado.', 'REGISTRATION_CLOSED');
    }
    if (env.registrationMode === 'invite') {
      const code = input.inviteCode?.trim() ?? '';
      if (!env.inviteCode || !sameText(code, env.inviteCode)) {
        throw new AppError(403, 'Código de convite inválido.', 'BAD_INVITE');
      }
    }
    if (input.termsVersion !== TERMS_VERSION) {
      throw conflict('Os Termos foram atualizados. Recarregue a página e leia a versão nova.', 'TERMS_OUTDATED');
    }
    if ((await prisma.user.count()) >= env.maxUsers) {
      throw forbidden('Limite de contas deste servidor atingido.', 'USER_LIMIT');
    }

    const exists = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (exists) throw conflict('Este e-mail já tem uma conta.', 'EMAIL_TAKEN');

    const passwordHash = await hashPassword(input.password);

    // Usuário + categorias padrão numa única transação: ou nasce tudo, ou nada.
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          termsAcceptedAt: new Date(),
          termsVersion: TERMS_VERSION,
        },
        select: { ...publicUser, sessionVersion: true },
      });
      await tx.category.createMany({
        data: DEFAULT_CATEGORIES.map((c, position) => ({ ...c, position, userId: user.id })),
      });
      return user;
    });
  },

  async login(input: LoginInput) {
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    const check = await checkPasswordThrottled(input.email, input.password, user?.passwordHash);
    if (!check.ok || !user) {
      // A contagem é por e-mail, exista a conta ou não: a mensagem é a mesma nos dois casos.
      const remaining = check.ok ? MAX_LOGIN_ATTEMPTS : check.remaining;
      throw new AppError(401, `E-mail ou senha incorretos. ${attemptsLeft(remaining)}`, 'BAD_CREDENTIALS');
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      sessionVersion: user.sessionVersion,
    };
  },

  /** Troca a senha e derruba todas as outras sessões. Retorna a nova versão da sessão. */
  async changePassword(userId: string, input: ChangePasswordInput) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, passwordHash: true } });
    if (!user) throw notFound('Usuário');

    const check = await checkPasswordThrottled(user.email, input.currentPassword, user.passwordHash);
    if (!check.ok) throw new AppError(422, `Senha atual incorreta. ${attemptsLeft(check.remaining)}`, 'BAD_PASSWORD');

    const problem = passwordProblem(input.newPassword, user.email);
    if (problem) throw new AppError(422, problem, 'VALIDATION');
    if (input.newPassword === input.currentPassword) {
      throw new AppError(422, 'A nova senha precisa ser diferente da atual.', 'VALIDATION');
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(input.newPassword), sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    });
    return updated.sessionVersion;
  },

  /** Confere a senha do usuário logado (exclusão de conta), com o mesmo bloqueio do login. */
  async confirmPassword(userId: string, password: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, passwordHash: true } });
    if (!user) throw notFound('Usuário');
    const check = await checkPasswordThrottled(user.email, password, user.passwordHash);
    if (!check.ok) throw new AppError(422, `Senha incorreta. ${attemptsLeft(check.remaining)}`, 'BAD_PASSWORD');
  },

  async me(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUser });
    if (!user) throw notFound('Usuário');
    return user;
  },
};
