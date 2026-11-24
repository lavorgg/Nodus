/**
 * Paleta categórica validada (ver backend/src/modules/categories/defaults.ts
 * para o raciocínio). Ordem fixa; cor nunca é a única identidade de uma
 * categoria — o nome sempre aparece junto.
 *
 * Estes hex são DADOS (gravados nas categorias e cartões). Para pintar na tela,
 * use paint(hex): no tema escuro cada um tem um passo próprio, validado para o
 * fundo escuro (globals.css, --c-<hex>).
 */
export const PALETTE = ['#2B67B8', '#B8700A', '#00899F', '#C43B55', '#6D50C2', '#4C8A1C', '#A9479C', '#A0520F'] as const;
export const NEUTRAL = '#6D6A62';

/**
 * Cores semânticas da interface, como variáveis CSS: os gráficos (SVG do
 * Recharts e do Selo) trocam de tema junto com o resto, sem JavaScript.
 * Os valores vivem em globals.css (claro no @theme, escuro nos blocos do tema).
 */
export const INK = 'var(--color-ink)';
export const INK_2 = 'var(--color-ink-2)';
export const INK_3 = 'var(--color-ink-3)'; // texto terciário: contraste AA em todos os fundos, nos dois temas
export const IN = 'var(--color-in)';
export const OUT = 'var(--color-out)';
export const RULE = 'var(--color-rule)';
export const SHEET = 'var(--color-sheet)';
/** Série recessiva: "mês passado" nos gráficos de ritmo. */
export const PREV = 'var(--color-prev)';
/** Barras sem destaque (dias da semana que não são o mais caro). */
export const MUTED_MARK = 'var(--color-muted-mark)';

/**
 * Rampa sequencial de UMA matiz (vermelho da saída) para o calendário.
 * Índice 0 = dia sem gasto (neutro). No escuro a rampa inverte (dia mais caro
 * = mais claro). Validada nos dois temas: luminosidade monotônica e degraus
 * visíveis (lib/theme-tokens.test.ts confere a partir do globals.css).
 */
export const HEAT = ['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)', 'var(--heat-5)'] as const;

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Cor de DADO (categoria, cartão, nó do fluxo) pronta para pintar: no claro,
 * o próprio hex; no escuro, o passo escuro correspondente (--c-<hex>). Uma
 * cor fora da paleta (criada por fora do app) continua com o próprio hex.
 * Valores que não são hex (já são var(...)) passam direto.
 */
export function paint(color: string | null | undefined, fallback: string = NEUTRAL): string {
  const c = (color ?? fallback).trim();
  return HEX.test(c) ? `var(--c-${c.slice(1).toLowerCase()}, ${c})` : c;
}

/** paint() em todos os valores de um mapa (cores dos grupos nos gráficos). */
export function paintAll<K extends string>(colors: Record<K, string>): Record<K, string> {
  return Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, paint(v as string)])) as Record<K, string>;
}
