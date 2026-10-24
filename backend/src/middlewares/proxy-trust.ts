import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { forbidden } from '../lib/errors';

export const PROXY_SECRET_HEADER = 'x-nodus-proxy-secret';
export const CLIENT_IP_HEADER = 'x-nodus-client-ip';

function sameSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * O navegador nunca fala com esta API: fala com o proxy /api do Next, que
 * repassa a requisição com dois cabeçalhos — o segredo compartilhado e o IP
 * real do cliente.
 *
 * Por que não confiar em X-Forwarded-For: o Next só preenche esse cabeçalho
 * quando o cliente NÃO manda um (`??=` no código do Next). Quem mandasse
 * "X-Forwarded-For: <ip aleatório>" a cada tentativa ganharia um limite novo
 * por requisição. Aqui o IP só é aceito quando vem junto do segredo.
 *
 * Com PROXY_SECRET definido (obrigatório em produção), requisição sem o
 * segredo é recusada: a API pode até estar exposta na internet (outra
 * hospedagem que a do site), mas só o proxy consegue usá-la.
 */
export function proxyTrust(req: Request, _res: Response, next: NextFunction): void {
  const socketIp = req.socket.remoteAddress ?? 'unknown';

  if (!env.proxySecret) {
    req.clientIp = socketIp;
    return next();
  }

  const secret = req.get(PROXY_SECRET_HEADER);
  if (!secret || !sameSecret(secret, env.proxySecret)) {
    throw forbidden('Acesso direto à API não é permitido.', 'PROXY_REQUIRED');
  }
  const forwarded = req.get(CLIENT_IP_HEADER)?.trim();
  req.clientIp = forwarded && isIP(forwarded) ? forwarded : socketIp;
  next();
}
