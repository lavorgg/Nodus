/**
 * Regras do proxy /api (src/app/api/[...path]/route.ts), separadas para teste:
 * arquivos de rota do Next só podem exportar os métodos HTTP.
 */

type Env = Record<string, string | undefined>;
type HeaderBag = { get(name: string): string | null };

export function isPrivateHost(hostname: string): boolean {
  if (hostname === 'localhost' || !hostname.includes('.')) return true; // inclui nomes de serviço do Docker ("api")
  if (hostname.endsWith('.internal') || hostname.endsWith('.local')) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(hostname);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** URL base da API, ou null se inválida — ou HTTP para fora da rede privada em produção. */
export function apiBase(env: Env): string | null {
  const raw = (env.API_URL ?? 'http://localhost:3333').replace(/\/$/, '');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (env.NODE_ENV === 'production' && url.protocol !== 'https:' && !isPrivateHost(url.hostname)) return null;
  return raw;
}

/**
 * IP real do cliente. Na Vercel, `x-real-ip` é escrito pela própria borda
 * (o valor enviado pelo navegador é sobrescrito). Atrás de outro proxy
 * reverso, defina CLIENT_IP_HEADER com o cabeçalho que ELE sobrescreve.
 * Sem nenhum dos dois (Next exposto direto), X-Forwarded-For é o que há — e é
 * falsificável; o bloqueio por e-mail continua valendo de qualquer forma.
 */
export function clientIp(headers: HeaderBag, env: Env): string | undefined {
  const first = (v: string | null) => v?.split(',')[0]?.trim() || undefined;
  const configured = env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (configured) return first(headers.get(configured));
  if (env.VERCEL === '1') return first(headers.get('x-real-ip')) ?? first(headers.get('x-forwarded-for'));
  return first(headers.get('x-forwarded-for'));
}

/** Escrita só da própria origem (Fetch Metadata; na falta, Origin × Host). */
export function sameOrigin(headers: HeaderBag): boolean {
  const site = headers.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = headers.get('origin');
  if (!origin) return true; // navegadores sem Fetch Metadata e sem Origin: o SameSite=Lax segue valendo
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
