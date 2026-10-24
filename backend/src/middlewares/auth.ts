import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { unauthorized } from '../lib/errors';
import { signSession, verifySession } from '../lib/jwt';

/**
 * Com HTTPS o cookie usa o prefixo `__Host-`: o navegador só o aceita se vier
 * com Secure, Path=/ e SEM Domain — nenhum subdomínio consegue sobrescrevê-lo
 * ou lê-lo. Em desenvolvimento (http://localhost) o prefixo é impossível, então
 * o nome é o simples. O frontend aceita os dois (proxy.ts).
 */
export const SESSION_COOKIE = env.cookieSecure ? '__Host-nodus_session' : 'nodus_session';

export const sessionCookieOptions: CookieOptions = {
  httpOnly: true, // inacessível a JavaScript: um XSS não rouba a sessão
  sameSite: 'lax', // não vai em POSTs vindos de outros sites (CSRF)
  secure: env.cookieSecure,
  path: '/',
};

export function startSession(res: Response, userId: string, version: number): void {
  res.cookie(SESSION_COOKIE, signSession(userId, version), {
    ...sessionCookieOptions,
    maxAge: env.sessionDays * 24 * 60 * 60 * 1000,
  });
}

export function endSession(res: Response): void {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
}

/**
 * Valida a assinatura E a versão da sessão no banco. A consulta extra (por
 * chave primária) é o preço de poder revogar sessões: trocar a senha, "sair
 * de todos os dispositivos" ou excluir a conta derruba na hora todo token
 * emitido antes — sem isso, um cookie roubado valeria até expirar.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  const session = typeof token === 'string' ? verifySession(token) : null;
  if (!session) throw unauthorized();

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { sessionVersion: true } });
  if (!user || user.sessionVersion !== session.version) throw unauthorized();

  req.userId = session.userId;
  next();
}

export function userIdOf(req: Request): string {
  if (!req.userId) throw unauthorized();
  return req.userId;
}
