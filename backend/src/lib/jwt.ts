import jwt from 'jsonwebtoken';
import { env } from '../config/env';

interface SessionPayload {
  sub: string;
  /** User.sessionVersion no momento do login: se o número mudar, a sessão morre. */
  ver: number;
}

const ISSUER = 'nodus-api';
const AUDIENCE = 'nodus-web';

export function signSession(userId: string, version: number): string {
  return jwt.sign({ sub: userId, ver: version } satisfies SessionPayload, env.jwtSecret, {
    expiresIn: `${env.sessionDays}d`,
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

/** Retorna { userId, version }, ou null se o token for inválido/expirado. Nunca lança. */
export function verifySession(token: string): { userId: string; version: number } | null {
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
    if (typeof payload === 'object' && typeof payload.sub === 'string' && Number.isInteger(payload.ver)) {
      return { userId: payload.sub, version: payload.ver as number };
    }
    return null;
  } catch {
    return null;
  }
}
