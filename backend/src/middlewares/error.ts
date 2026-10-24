import type { NextFunction, Request, Response } from 'express';
import { ZodError, z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { AppError } from '../lib/errors';

interface ErrorBody {
  error: string;
  code: string;
  fields?: Record<string, string[] | undefined>;
  retryAfter?: number;
}

/**
 * Formato único de erro: { error, code, fields? }. O frontend decide a UX pelo
 * `code`, não pelo texto. Stack trace e SQL nunca saem do servidor.
 */
export function errorHandler(err: unknown, _req: Request, res: Response<ErrorBody>, _next: NextFunction) {
  if (err instanceof AppError) {
    if (err.retryAfter !== undefined) res.setHeader('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({
      error: err.message,
      code: err.code ?? 'ERROR',
      ...(err.retryAfter !== undefined ? { retryAfter: err.retryAfter } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(422).json({
      error: err.issues[0]?.message ?? 'Dados inválidos.',
      code: 'VALIDATION',
      fields: z.flattenError(err).fieldErrors as Record<string, string[] | undefined>,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002':
        return res.status(409).json({ error: 'Já existe um registro com esses dados.', code: 'DUPLICATE' });
      case 'P2025':
        return res.status(404).json({ error: 'Registro não encontrado.', code: 'NOT_FOUND' });
      case 'P2003':
        return res.status(409).json({ error: 'Registro vinculado a outros dados.', code: 'IN_USE' });
    }
  }

  // Erros do express.json: JSON malformado e corpo grande demais.
  const type = typeof err === 'object' && err !== null ? (err as { type?: string }).type : undefined;
  if (type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido no corpo da requisição.', code: 'BAD_JSON' });
  }
  if (type === 'entity.too.large') {
    return res.status(413).json({ error: 'Requisição grande demais.', code: 'TOO_LARGE' });
  }

  console.error('[nodus] erro não tratado:', err);
  return res.status(500).json({ error: 'Erro interno. Tente novamente.', code: 'INTERNAL' });
}
