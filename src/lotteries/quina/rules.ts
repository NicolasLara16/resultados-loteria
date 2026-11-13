/**
 * Regras da Quina (docs/07 §4; docs/12 §2.2, §2.4, D31): CONFIGURAÇÃO
 * apenas — toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - Faixas com `tier` = `faixa` do `listaRateioPremio` oficial (P16):
 *   1 = Quina (5) … 4 = Duque (2), CONFIRMADOS pelas fixtures reais
 *   `tests/fixtures/quina/7164.caixa.json` (F1, acumulado) e `7051.caixa.json`
 *   (F5, Quina de São João 2026).
 * - Mesmo caso da Mega: jogo simples = sorteio = 5 (`g = drawSize`).
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, quinaRules);
}

/** Confere a aposta pelo motor (docs/12 §2.1). */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  return checkNumericBet(bet, draw, quinaRules);
}

/** Contrato estático da Quina (docs/07 §4; preço verificado em 2026-11-12). */
export const quinaRules: LotteryRules = {
  id: 'quina',
  universe: { min: 1, max: 80 },
  pick: { min: 5, max: 15 },
  drawSize: 5,
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 5, label: 'Quina' },
    { kind: 'hits', tier: 2, hits: 4, label: 'Quadra' },
    { kind: 'hits', tier: 3, hits: 3, label: 'Terno' },
    { kind: 'hits', tier: 4, hits: 2, label: 'Duque' },
  ],
  // Preço da aposta simples (5 dezenas): R$ 3,00 = 300 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO na página oficial (docs/12 §2.2); o
  // reajuste anterior (de R$ 2,50 para R$ 3,00) não tem data verificada —
  // nenhum cálculo de prêmio usa este campo (D20).
  price: {
    value: 300,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/quina',
  },
  validate: validateBet,
  check: checkBet,
};
