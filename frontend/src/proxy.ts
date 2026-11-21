import { NextResponse, type NextRequest } from 'next/server';

/**
 * Roda no servidor antes de cada página (Next 16: ex-middleware). Três tarefas:
 *
 * 1. HTTPS: se a requisição chegou por HTTP atrás de um proxy TLS, redireciona
 *    (308) para HTTPS. Na Vercel isso já acontece na borda; aqui cobre
 *    qualquer outra hospedagem. FORCE_HTTPS=false desliga (Docker local).
 *
 * 2. Content-Security-Policy com nonce por requisição: só scripts com o nonce
 *    desta resposta (e os que eles carregam — 'strict-dynamic') rodam. Um
 *    script injetado por XSS não tem o nonce e é bloqueado pelo navegador.
 *    O Next lê a CSP do cabeçalho da requisição e aplica o nonce nos seus
 *    próprios scripts; por isso as páginas são renderizadas por requisição
 *    (o layout raiz chama headers()).
 *
 * 3. Guarda de rota: sem cookie de sessão, nem renderiza a página do app — vai
 *    direto para /entrar. Só checa PRESENÇA; a validade é decidida pela API.
 *    Se o cookie estiver vencido, a primeira chamada volta 401 e o cliente
 *    limpa a sessão. /entrar nunca redireciona para o app (sem loop).
 */

const PROTECTED = ['/fita', '/painel', '/cartoes', '/categorias', '/conta'];
// `__Host-` com HTTPS (produção), nome simples em http://localhost.
const SESSION_COOKIES = ['__Host-nodus_session', 'nodus_session'];

function contentSecurityPolicy(nonce: string, dev: boolean): string {
  return [
    "default-src 'self'",
    // 'unsafe-eval' só em desenvolvimento (o React usa eval para mensagens de erro e HMR).
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // Estilos inline (atributo style do React/Recharts) não aceitam nonce;
    // CSS não executa código, o risco residual é baixo.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

function isLoopback(host: string): boolean {
  const name = host.replace(/:\d+$/, '');
  return name === 'localhost' || name === '127.0.0.1' || name === '[::1]';
}

export function proxy(request: NextRequest) {
  const prod = process.env.NODE_ENV === 'production';
  const { pathname } = request.nextUrl;

  if (prod && process.env.FORCE_HTTPS !== 'false') {
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const host = request.headers.get('host') ?? '';
    if (proto === 'http' && !isLoopback(host)) {
      const url = request.nextUrl.clone();
      url.protocol = 'https:';
      url.port = '';
      return NextResponse.redirect(url, 308);
    }
  }

  const isProtected = PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (isProtected && !SESSION_COOKIES.some((name) => request.cookies.has(name))) {
    const url = request.nextUrl.clone();
    url.pathname = '/entrar';
    url.search = '';
    return NextResponse.redirect(url);
  }

  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce, !prod);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('content-security-policy', policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Páginas apenas: /api tem o próprio tratamento (route handler) e os
      // estáticos versionados não precisam de CSP por requisição.
      source:
        '/((?!api/|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|icons/|manifest.webmanifest|robots.txt).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
