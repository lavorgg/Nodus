/**
 * Cliente HTTP único do app. Toda chamada vai para a MESMA origem (/api/*),
 * que o Next repassa para a API Express — o cookie de sessão viaja sozinho.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly fields?: Record<string, string[] | undefined>,
    /** Segundos até poder tentar de novo (bloqueio de login, limite de requisições). */
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let redirecting = false;

/** Sessão expirou no meio do uso: limpa o cookie velho e volta para o login. */
function handleExpiredSession() {
  if (redirecting || typeof window === 'undefined') return;
  redirecting = true;
  void fetch('/api/auth/logout', { method: 'POST' }).finally(() => {
    window.location.assign('/entrar?sessao=expirada');
  });
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...rest,
      credentials: 'same-origin',
      headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError('Sem conexão com o servidor. Verifique sua internet.', 0, 'NETWORK');
  }

  if (res.status === 401 && !path.startsWith('/auth/')) {
    handleExpiredSession();
  }
  if (res.status === 204) return undefined as T;

  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const body = (data ?? {}) as {
      error?: string;
      code?: string;
      fields?: Record<string, string[] | undefined>;
      retryAfter?: number;
    };
    const retryAfter = body.retryAfter ?? (Number(res.headers.get('retry-after')) || undefined);
    throw new ApiError(body.error ?? `Erro ${res.status}.`, res.status, body.code ?? 'ERROR', body.fields, retryAfter);
  }
  return data as T;
}

/** Fetcher do SWR: a chave é o próprio path. */
export const fetcher = <T,>(path: string) => api<T>(path);
