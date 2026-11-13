/**
 * Regras da Lotomania (docs/07 §5; docs/12 §2.2, §2.5, D31): CONFIGURAÇÃO
 * apenas — toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - Universo 0–99 ("00" = 0 no domínio, D13; a posição do 00 no volante é do
 *   docs/11) e aposta FIXA de 50 dezenas (`pick 50–50`).
 * - Sorteio de 20: `g = 50 ≠ drawSize = 20` — a aposta simples é inteira e
 *   rende exatamente a faixa igual a `k` (R1/motor).
 * - **P14/P16 RESOLVIDOS (fixtures reais):** o `listaRateioPremio` da
 *   Lotomania tem 7 faixas — 1 = 20, 2 = 19, 3 = 18, 4 = 17, 5 = 16,
 *   6 = 15 e **7 = 0 acertos (zerado)**, confirmado por
 *   `tests/fixtures/lotomania/2997.caixa.json` (F1). O docs/07 (20–15 + 0)
 *   estava certo; a variante "16–20 e 0" não procede. NOTA para o adapter
 *   (3.1-B): concursos ANTIGOS tinham 6 faixas SEM 15 acertos e o zerado
 *   era a faixa 6 (`lotomania/1`), e a Quina antiga não tinha Duque —
 *   faixas variam por época; consistência por módulo na 3.1-B.
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, lotomaniaRules);
}

/** Confere a aposta pelo motor (docs/12 §2.1). */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  return checkNumericBet(bet, draw, lotomaniaRules);
}

/**
 * Aposta-espelho (docs/07 §5; docs/12 §2.5): o complemento da aposta em
 * 0..99 — a Lotomania premia o zerado, então a espelho é conferida IGUAL às
 * outras (50 dezenas vs. 20 sorteadas). Pura: não muta a entrada; pressupõe
 * aposta VÁLIDA (50 inteiros distintos em 0..99) e lança `RangeError`
 * (falha fechada) caso contrário.
 */
export function mirrorBet(bet: Bet): Bet {
  const numbers = bet.numbers;
  if (
    !Array.isArray(numbers) ||
    numbers.length !== lotomaniaRules.pick.min ||
    new Set(numbers).size !== numbers.length
  ) {
    throw new RangeError(
      `mirrorBet: aposta da Lotomania deve ter exatamente ${lotomaniaRules.pick.min} dezenas distintas`,
    );
  }
  const marked = new Set(numbers);
  for (const n of marked) {
    if (
      !Number.isInteger(n) ||
      n < lotomaniaRules.universe.min ||
      n > lotomaniaRules.universe.max
    ) {
      throw new RangeError(
        `mirrorBet: dezena ${String(n)} fora do universo ${lotomaniaRules.universe.min}–${lotomaniaRules.universe.max}`,
      );
    }
  }
  const mirror: number[] = [];
  for (let n = lotomaniaRules.universe.min; n <= lotomaniaRules.universe.max; n++) {
    if (!marked.has(n)) {
      mirror.push(n);
    }
  }
  return { numbers: mirror }; // já sai em ordem crescente
}

/** Contrato estático da Lotomania (docs/07 §5; preço verificado em 2026-11-12). */
export const lotomaniaRules: LotteryRules = {
  id: 'lotomania',
  universe: { min: 0, max: 99 },
  pick: { min: 50, max: 50 },
  drawSize: 20,
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 20, label: '20 acertos' },
    { kind: 'hits', tier: 2, hits: 19, label: '19 acertos' },
    { kind: 'hits', tier: 3, hits: 18, label: '18 acertos' },
    { kind: 'hits', tier: 4, hits: 17, label: '17 acertos' },
    { kind: 'hits', tier: 5, hits: 16, label: '16 acertos' },
    { kind: 'hits', tier: 6, hits: 15, label: '15 acertos' },
    { kind: 'hits', tier: 7, hits: 0, label: '0 acertos' },
  ],
  // Preço da aposta única (50 dezenas): R$ 3,00 = 300 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO na página oficial (docs/12 §2.2).
  price: {
    value: 300,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/lotomania',
  },
  validate: validateBet,
  check: checkBet,
};
