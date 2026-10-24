import type { NextRequest } from 'next/server';
import { apiBase, clientIp, sameOrigin } from '@/lib/bff';

/**
 * BFF: o navegador só conversa com a própria origem (/api/*); este handler
 * repassa para a API Express. Ganhos:
 *  - cookie de sessão httpOnly first-party, sem CORS e sem cookie de terceiros;
 *  - API_URL é lida em RUNTIME (diferente de `rewrites`, que congela o destino
 *    no build) — a mesma imagem Docker funciona em qualquer ambiente.
 *
 * Segurança (o que este handler garante antes de repassar):
 *  - escrita (POST/PATCH/PUT/DELETE) só da própria origem (Sec-Fetch-Site/Origin):
 *    segunda barreira contra CSRF, além do cookie SameSite=Lax;
 *  - o IP do cliente vai para a API num cabeçalho próprio, junto do segredo
 *    compartilhado (PROXY_SECRET). Cabeçalhos x-nodus-*, X-Forwarded-For e
 *    afins vindos do navegador são descartados — não dá para forjar o IP;
 *  - em produção, API_URL fora da rede privada precisa ser HTTPS;
 *  - corpo limitado e tempo máximo de espera pela API.
 */
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 20_000;

// Cabeçalhos "hop-by-hop" não podem ser repassados entre conexões.
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'te',
  'trailer',
  'upgrade',
  'proxy-authorization',
  'proxy-authenticate',
  'host',
  'content-length',
]);
// Nunca repassados do navegador para a API: só este handler define identidade/origem.
const CLIENT_CONTROLLED = /^(x-nodus-|x-forwarded-|x-real-ip$|forwarded$|cf-connecting-ip$|true-client-ip$)/;
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const json = (status: number, error: string, code: string) =>
  Response.json({ error, code }, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function forward(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  if (UNSAFE_METHODS.has(request.method) && !sameOrigin(request.headers)) {
    return json(403, 'Requisição de outra origem recusada.', 'CROSS_SITE');
  }

  const base = apiBase(process.env);
  const secret = process.env.PROXY_SECRET;
  if (!base || (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32))) {
    console.error('[nodus] API_URL precisa ser HTTPS (fora da rede privada) e PROXY_SECRET precisa ter 32+ caracteres em produção.');
    return json(500, 'Servidor mal configurado.', 'MISCONFIGURED');
  }

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) return json(413, 'Requisição grande demais.', 'TOO_LARGE');

  const { path } = await params;
  const target = `${base}/api/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const k = key.toLowerCase();
    if (!HOP_BY_HOP.has(k) && !CLIENT_CONTROLLED.test(k)) headers.set(key, value);
  });
  const ip = clientIp(request.headers, process.env);
  if (ip) headers.set('x-nodus-client-ip', ip);
  if (secret) headers.set('x-nodus-proxy-secret', secret);

  let body: ArrayBuffer | undefined;
  if (!['GET', 'HEAD'].includes(request.method)) {
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) return json(413, 'Requisição grande demais.', 'TOO_LARGE');
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      return json(504, 'A API demorou demais para responder. Tente de novo.', 'API_TIMEOUT');
    }
    return json(502, 'Não foi possível falar com a API. Ela está rodando?', 'API_UNREACHABLE');
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const k = key.toLowerCase();
    if (!HOP_BY_HOP.has(k) && k !== 'set-cookie' && k !== 'content-encoding') responseHeaders.set(key, value);
  });
  // set-cookie pode vir repetido; getSetCookie() preserva cada um.
  for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append('set-cookie', cookie);
  responseHeaders.set('Cache-Control', 'private, no-store');

  return new Response(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
export const PUT = forward;
export const DELETE = forward;
