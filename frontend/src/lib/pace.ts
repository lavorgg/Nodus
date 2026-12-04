/**
 * Quando uma comparação de ritmo merece virar julgamento (cor vermelha/verde,
 * "acima do ritmo", "Atenção").
 *
 * No começo do mês, um único gasto fixo (assinatura, aluguel) parece
 * descontrole: no dia 4, o Gamepass sozinho é "31% do orçamento com 13% do
 * mês". E R$ 59 a mais que o mês passado vira "▲ 88%". Alerta que dispara
 * todo começo de mês ensina a ignorar alertas.
 *
 * Regras (os números continuam visíveis; só o julgamento some):
 *  - mês corrente com menos de MIN_DAYS_FOR_PACE dias: cedo demais;
 *  - diferença absoluta menor que MIN_PACE_DIFF_CENTS: irrelevante, por maior que seja em %;
 *  - categoria com um lançamento só: um gasto não é ritmo.
 */
export const MIN_DAYS_FOR_PACE = 7;
export const MIN_PACE_DIFF_CENTS = 5_000;

interface MonthPosition {
  isCurrentMonth: boolean;
  elapsedDays: number;
}

function tooEarly(o: MonthPosition): boolean {
  return o.isCurrentMonth && o.elapsedDays < MIN_DAYS_FOR_PACE;
}

/** "▲ 88% vs dia 4 do mês passado": pode ganhar cor de alerta/bom? */
export function canJudgeComparison(o: MonthPosition, nowCents: number, beforeCents: number): boolean {
  if (tooEarly(o)) return false;
  return Math.abs(nowCents - beforeCents) >= MIN_PACE_DIFF_CENTS;
}

/**
 * Orçamento "acima do ritmo": só no mês corrente, a partir do 7º dia e com
 * pelo menos 2 lançamentos na categoria. `count` indefinido = desconhecido
 * (não bloqueia).
 */
export function canJudgeBudgetPace(o: MonthPosition, count?: number): boolean {
  if (!o.isCurrentMonth || tooEarly(o)) return false;
  return count === undefined || count >= 2;
}
