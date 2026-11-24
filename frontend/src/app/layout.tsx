import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { HydrationGuard } from '@/components/shell/HydrationGuard';
import { parseTheme, THEME_COLOR, THEME_COOKIE } from '@/lib/theme';
import { grotesk, plexMono, shoulders } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Nodus', template: '%s · Nodus' },
  description: 'Finanças pessoais anotadas em uma linha. Digite "42,90 mercado ontem" e pronto.',
  // App pessoal com dados financeiros: nada aqui deve ir para buscadores.
  robots: { index: false, follow: false, nocache: true },
  referrer: 'same-origin',
  formatDetection: { telephone: false, email: false, address: false },
  // iPhone/iPad: "Adicionar à Tela de Início" abre sem a barra do Safari. O ícone
  // vem de src/app/apple-icon.png (180 px, sem transparência: o iOS arredonda).
  // statusBarStyle 'default': a barra de status fica acima do app, nada some atrás do notch.
  appleWebApp: { capable: true, title: 'Nodus', statusBarStyle: 'default' },
};

/**
 * Cor da barra do navegador/PWA: a do tema escolhido; sem escolha, uma por
 * esquema do sistema (o navegador escolhe pela media query).
 */
export async function generateViewport(): Promise<Viewport> {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return {
    themeColor: theme
      ? THEME_COLOR[theme]
      : [
          { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
          { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
        ],
    width: 'device-width',
    initialScale: 1,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Lê os cabeçalhos para renderizar por requisição: a CSP leva um nonce novo
  // a cada resposta (src/proxy.ts) e o Next só consegue aplicá-lo aos próprios
  // scripts em páginas dinâmicas. Página estática = HTML sem nonce = bloqueado.
  await headers();
  // Tema escolhido (cookie): já sai no HTML, então a página não "pisca" clara.
  // Sem escolha, o CSS segue o sistema (prefers-color-scheme).
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html
      lang="pt-BR"
      data-theme={theme ?? undefined}
      // O botão de tema muda data-theme direto no <html>, fora do React.
      suppressHydrationWarning
      className={`${grotesk.variable} ${plexMono.variable} ${shoulders.variable}`}
    >
      <body>
        <a
          href="#conteudo"
          className="sr-only-focusable fixed top-2 left-2 z-[60] rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-paper"
        >
          Pular para o conteúdo
        </a>
        {children}
        <HydrationGuard />
      </body>
    </html>
  );
}
