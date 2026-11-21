import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { HydrationGuard } from '@/components/shell/HydrationGuard';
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

export const viewport: Viewport = {
  themeColor: '#e9ede7',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Lê os cabeçalhos para renderizar por requisição: a CSP leva um nonce novo
  // a cada resposta (src/proxy.ts) e o Next só consegue aplicá-lo aos próprios
  // scripts em páginas dinâmicas. Página estática = HTML sem nonce = bloqueado.
  await headers();
  return (
    <html lang="pt-BR" className={`${grotesk.variable} ${plexMono.variable} ${shoulders.variable}`}>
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
