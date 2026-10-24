/**
 * Paleta categórica validada (ver backend/src/modules/categories/defaults.ts
 * para o raciocínio). Ordem fixa; cor nunca é a única identidade de uma
 * categoria — o nome sempre aparece junto.
 */
export const PALETTE = ['#2B67B8', '#B8700A', '#00899F', '#C43B55', '#6D50C2', '#4C8A1C', '#A9479C', '#A0520F'] as const;
export const NEUTRAL = '#6D6A62';

/** Cores semânticas (não categóricas): entrada, saída, tinta. */
export const INK = '#142028';
export const INK_2 = '#4A5A60';
export const INK_3 = '#5C6864'; // texto terciário: contraste AA em todos os fundos
export const IN = '#1D6B4F';
export const OUT = '#B4372B';
export const RULE = '#D3DBD4';
export const SHEET = '#F7F8F4';

/**
 * Rampa sequencial de UMA matiz (vermelho da saída), clara → escura, para o
 * calendário. Validada: luminosidade monotônica, degraus visíveis e o tom mais
 * claro ainda contrasta com o fundo. Índice 0 = dia sem gasto (neutro).
 */
export const HEAT = ['#E2E7E0', '#E59C8B', '#D4755F', '#BC5340', '#963526', '#661E14'] as const;
