import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

/**
 * Cabeçalhos de segurança de todas as respostas. A Content-Security-Policy
 * NÃO está aqui: ela leva um nonce novo a cada requisição (src/proxy.ts).
 */
const securityHeaders = [
  // HTTPS obrigatório por 2 anos, inclusive subdomínios. Só em produção: em
  // http://localhost o navegador ignoraria, mas num domínio de testes com
  // HTTPS ele "grudaria" por 2 anos. `preload` fica de fora de propósito: é um
  // compromisso permanente com a lista dos navegadores — decida quando tiver
  // domínio próprio (https://hstspreload.org).
  ...(isProd ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // Nada de URL (que pode conter o mês aberto, buscas) vazando para outros sites.
  { key: 'Referrer-Policy', value: 'same-origin' },
  // O app não usa nenhum recurso sensível do navegador: tudo desligado.
  {
    key: 'Permissions-Policy',
    value:
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), display-capture=(), browsing-topics=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'Origin-Agent-Cluster', value: '?1' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Gera .next/standalone com só o necessário para rodar: a imagem Docker
  // não precisa de node_modules inteiro. Na Vercel, o build é o nativo dela.
  output: process.env.VERCEL ? undefined : 'standalone',
  poweredByHeader: false,
  agentRules: false,
  // Sem source maps de produção no navegador: não entrega o código-fonte pronto.
  productionBrowserSourceMaps: false,
  // Só vale para `next dev`. Por padrão o Next 16 bloqueia os scripts de
  // desenvolvimento quando a página é aberta por qualquer host que não seja
  // `localhost` (ex.: 127.0.0.1 ou o endereço "Network" que o próprio Next
  // imprime). A página aparece, mas o React não liga e nenhum botão responde.
  // Liberamos loopback e as faixas de rede privada (celular na mesma rede).
  allowedDevOrigins: [
    '127.0.0.1',
    '[::1]',
    '192.168.*.*',
    '10.*.*.*',
    ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`),
    // Hosts extras separados por vírgula (ex.: VPN 100.*.*.*, nome da máquina).
    ...(process.env.DEV_ORIGINS ?? '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean),
  ],
  async redirects() {
    return [{ source: '/', destination: '/fita', permanent: false }];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Respostas da API (dados financeiros) nunca vão para cache nem são indexadas.
      {
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
};

export default nextConfig;
