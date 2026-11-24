/**
 * Tema claro/escuro (v4.3).
 *
 *  - "system" (padrão): segue o sistema (prefers-color-scheme), sem cookie.
 *  - "light" / "dark": escolha da pessoa, guardada no cookie nodus_tema.
 *
 * Cookie, não localStorage: o servidor lê o cookie e a página já chega com
 * data-theme certo no <html>. Com localStorage, só um script antes da pintura
 * evitaria o "piscar" do tema claro — e a CSP com nonce barraria esse script.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

export const THEME_COOKIE = 'nodus_tema';
const ONE_YEAR = 60 * 60 * 24 * 365;

/** Fundo da página em cada tema: cor da barra do navegador/PWA (meta theme-color). */
export const THEME_COLOR: Record<Theme, string> = { light: '#e9ede7', dark: '#0e1416' };

/** Valor do cookie → escolha explícita, ou null (segue o sistema). Qualquer outra coisa é ignorada. */
export function parseTheme(value: string | undefined | null): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

/** Linha de Set-Cookie (document.cookie) para a escolha; "system" apaga o cookie. */
export function themeCookie(choice: ThemeChoice, secure: boolean): string {
  const base = `${THEME_COOKIE}=${choice === 'system' ? '' : choice}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}`;
  return choice === 'system' ? `${base}; Max-Age=0` : `${base}; Max-Age=${ONE_YEAR}`;
}

/** Escolha atual, lida do <html> (o servidor já pôs data-theme a partir do cookie). */
export function currentChoice(): ThemeChoice {
  if (typeof document === 'undefined') return 'system';
  return parseTheme(document.documentElement.dataset.theme) ?? 'system';
}

/** Tema que está na tela agora: a escolha, ou o do sistema. */
export function effectiveTheme(choice: ThemeChoice = currentChoice()): Theme {
  if (choice !== 'system') return choice;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Aplica na hora (sem recarregar) e guarda a escolha. */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') delete root.dataset.theme;
  else root.dataset.theme = choice;
  document.cookie = themeCookie(choice, location.protocol === 'https:');
  // Barra do navegador / app instalado acompanha o tema.
  const color = THEME_COLOR[effectiveTheme(choice)];
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    if (choice === 'system' && meta.media) {
      meta.content = meta.media.includes('dark') ? THEME_COLOR.dark : THEME_COLOR.light;
    } else {
      meta.content = color;
    }
  }
}
