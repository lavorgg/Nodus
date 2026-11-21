import type { MetadataRoute } from 'next';

/**
 * Manifesto do PWA (servido em /manifest.webmanifest; o Next põe o <link> no
 * <head> sozinho). Só torna o Nodus INSTALÁVEL — ícone na tela inicial e
 * abertura sem a barra do navegador. Não há service worker: nada de dado
 * financeiro em cache no aparelho, e sem internet o app simplesmente não abre.
 *
 * Os PNGs foram gerados a partir de src/app/icon.svg. Se o logo mudar,
 * gere-os de novo (o teste src/lib/pwa.test.ts confere tamanhos e arquivos).
 */
const PAPER = '#e9ede7'; // --color-paper (globals.css): mesma cor do fundo das telas

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Nodus',
    short_name: 'Nodus',
    description: 'Finanças pessoais anotadas em uma linha.',
    lang: 'pt-BR',
    dir: 'ltr',
    // /fita sem sessão cai em /entrar (src/proxy.ts); com sessão, abre direto no app.
    start_url: '/fita',
    scope: '/',
    display: 'standalone',
    background_color: PAPER,
    theme_color: PAPER,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Sem cantos arredondados: o Android recorta no formato do aparelho (círculo, gota…).
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
