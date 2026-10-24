export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    /** Segundos até poder tentar de novo (vira o cabeçalho Retry-After). */
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what: string) => new AppError(404, `${what} não encontrado(a).`, 'NOT_FOUND');
export const conflict = (message: string, code = 'CONFLICT') => new AppError(409, message, code);
export const unauthorized = (message = 'Sessão inválida ou expirada.') =>
  new AppError(401, message, 'UNAUTHORIZED');
export const forbidden = (message = 'Acesso negado.', code = 'FORBIDDEN') => new AppError(403, message, code);
