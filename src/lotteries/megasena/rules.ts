/**
 * Regras da Mega-Sena (docs/07 §2; docs/12 §2.2, D31): CONFIGURAÇÃO apenas —
 * toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - Faixas com `tier` = `faixa` do `listaRateioPremio` oficial (P16: 1/2/3
 *   confirmados pelas fixtures reais 3080–3084).
 * - Regressão: os testes atuais da Mega passam SEM mudança de valores
 *   (contagens, jogos e totais idênticos ao motor anterior).
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, megaSenaRules);
}

/** Confere a aposta pelo motor (docs/12 §2.1). */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  return checkNumericBet(bet, draw, megaSenaRules);
}

/** Contrato estático da Mega-Sena (docs/07 §2; preço verificado em 2026-11-12). */
export const megaSenaRules: LotteryRules = {
  id: 'megasena',
  universe: { min: 1, max: 60 },
  pick: { min: 6, max: 20 },
  drawSize: 6,
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 6, label: 'Sena' },
    { kind: 'hits', tier: 2, hits: 5, label: 'Quina' },
    { kind: 'hits', tier: 3, hits: 4, label: 'Quadra' },
  ],
  // Preço da aposta simples (6 dezenas): R$ 6,00 = 600 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO na página oficial; o início exato do
  // reajuste (de R$ 5,00 para R$ 6,00) não foi verificado — nenhum cálculo de
  // prêmio usa este campo (D20).
  price: {
    value: 600,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/megasena',
  },
  validate: validateBet,
  check: checkBet,
};
