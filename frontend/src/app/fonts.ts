import localFont from 'next/font/local';

/**
 * Fontes auto-hospedadas (pacotes @fontsource no npm), não Google Fonts:
 *  - o build não depende de rede externa (nem de fonts.googleapis.com estar
 *    acessível na sua rede/CI/Docker);
 *  - nenhuma requisição a terceiros no runtime (privacidade e velocidade);
 *  - next/font/local ainda gera preload e fallback com métricas ajustadas,
 *    então o texto não "pula" quando a fonte carrega.
 */
export const grotesk = localFont({
  src: '../../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
  weight: '400 900',
  variable: '--font-grotesk',
  display: 'swap',
});

export const plexMono = localFont({
  src: [
    { path: '../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2', weight: '400' },
    { path: '../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2', weight: '500' },
    { path: '../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2', weight: '600' },
  ],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const shoulders = localFont({
  src: '../../node_modules/@fontsource-variable/big-shoulders/files/big-shoulders-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-shoulders',
  display: 'swap',
  preload: false,
});
