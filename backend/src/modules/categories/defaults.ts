import type { Kind } from '../../lib/validation';

/**
 * Paleta categórica com referência às cédulas do Real (azul, ocre da de 20,
 * ciano da de 100, rosa da de 10, violeta da de 5, verde, ameixa, marrom da
 * de 50) — mas com croma e luminosidade ajustados e VALIDADOS por script
 * (faixa de luminosidade, croma mínimo, separação para daltonismo entre
 * vizinhas, contraste >= 3:1 contra o fundo). A versão "fiel às cédulas" foi
 * reprovada: três tons liam como cinza.
 *
 * Ordem fixa, nunca reciclada. Cor nunca é a única identidade: toda marca de
 * categoria no app vem com o nome escrito ao lado.
 *
 * Mantida em sincronia com frontend/src/lib/palette.ts.
 */
export const PALETTE = [
  '#2B67B8',
  '#B8700A',
  '#00899F',
  '#C43B55',
  '#6D50C2',
  '#4C8A1C',
  '#A9479C',
  '#A0520F',
] as const;

/** Cinza neutro reservado para "Outros" / cauda agrupada. Não é um slot da paleta. */
export const NEUTRAL = '#6D6A62';

export interface DefaultCategory {
  name: string;
  kind: Kind;
  color: string;
}

/** Toda conta nova nasce com estas categorias: ninguém começa numa tela vazia. */
export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { name: 'Moradia', kind: 'EXPENSE', color: '#2B67B8' },
  { name: 'Restaurantes', kind: 'EXPENSE', color: '#B8700A' },
  { name: 'Transporte', kind: 'EXPENSE', color: '#00899F' },
  { name: 'Saúde', kind: 'EXPENSE', color: '#C43B55' },
  { name: 'Lazer', kind: 'EXPENSE', color: '#6D50C2' },
  { name: 'Mercado', kind: 'EXPENSE', color: '#4C8A1C' },
  { name: 'Assinaturas', kind: 'EXPENSE', color: '#A9479C' },
  { name: 'Compras', kind: 'EXPENSE', color: '#A0520F' },
  { name: 'Outros', kind: 'EXPENSE', color: NEUTRAL },
  { name: 'Salário', kind: 'INCOME', color: '#4C8A1C' },
  { name: 'Extra', kind: 'INCOME', color: '#00899F' },
  { name: 'Rendimentos', kind: 'INCOME', color: '#2B67B8' },
  { name: 'Outros', kind: 'INCOME', color: NEUTRAL },
];
