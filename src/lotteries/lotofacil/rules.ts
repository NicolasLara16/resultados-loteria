/**
 * Regras da Lotofácil (docs/07 §3; docs/12 §2.2–2.3, D31): CONFIGURAÇÃO
 * apenas — toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - Faixas com `tier` = `faixa` do `listaRateioPremio` oficial (P16):
 *   1 = 15 acertos … 5 = 11 acertos, CONFIRMADOS pelas fixtures reais
 *   `tests/fixtures/lotofacil/3826.caixa.json` (F1) e `3780.caixa.json` (F5).
 * - Mesmo caso da Mega: jogo simples = sorteio = 15 (`g = drawSize`).
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, lotofacilRules);
}

/** Confere a aposta pelo motor (docs/12 §2.1). */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  return checkNumericBet(bet, draw, lotofacilRules);
}

/** Contrato estático da Lotofácil (docs/07 §3; preço verificado em 2026-11-12). */
export const lotofacilRules: LotteryRules = {
  id: 'lotofacil',
  universe: { min: 1, max: 25 },
  pick: { min: 15, max: 20 },
  drawSize: 15,
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 15, label: '15 acertos' },
    { kind: 'hits', tier: 2, hits: 14, label: '14 acertos' },
    { kind: 'hits', tier: 3, hits: 13, label: '13 acertos' },
    { kind: 'hits', tier: 4, hits: 12, label: '12 acertos' },
    { kind: 'hits', tier: 5, hits: 11, label: '11 acertos' },
  ],
  // Preço da aposta simples (15 dezenas): R$ 3,50 = 350 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO na página oficial (docs/12 §2.2); o
  // reajuste anterior (de R$ 3,00 para R$ 3,50) não tem data verificada —
  // nenhum cálculo de prêmio usa este campo (D20).
  price: {
    value: 350,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/lotofacil',
  },
  validate: validateBet,
  check: checkBet,
};
