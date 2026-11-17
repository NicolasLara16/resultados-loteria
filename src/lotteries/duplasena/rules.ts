/**
 * Regras da Dupla Sena (docs/07 §6; docs/12 §2.2, §2.6, D31): CONFIGURAÇÃO
 * apenas — toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - DOIS sorteios por concurso (1º e 2º, globos independentes): a MESMA
 *   aposta concorre nos dois e pode ser premiada nos dois. O `check` da
 *   Dupla exige `secondNumbers` (falha fechada: concurso sem 2º sorteio
 *   nunca vira "0 acertos" silencioso no 2º).
 * - Faixas por SORTEIO (`draw: 1 | 2`): sena/quina/quadra/terno em cada um.
 *   Prêmios dos dois sorteios SOMAM no total estimado (docs/12 §2.6).
 * - **P16 — numeração de faixas CONFIRMADA pela fixture F1 (docs/12 §6):**
 *   o `listaRateioPremio` real do concurso 3030 (capturado em 17/11/2026,
 *   `tests/fixtures/duplasena/3030.caixa.json`) traz 8 faixas — 1–4 =
 *   1º sorteio (6/5/4/3 acertos) e 5–8 = 2º sorteio (mesma ordem), exatamente
 *   a numeração usada abaixo. O fechamento formal do P16 (e a conferência do
 *   concurso especial 2940, F5, também 8 faixas) fica no adapter (3.2-3).
 * - **Bônus da Dupla de Páscoa:** NÃO modelado neste ciclo — o rateio REAL
 *   do concurso especial 2940 (04/04/2026, fixture F5) tem as MESMAS 8 faixas,
 *   sem faixa extra no `listaRateioPremio`; a existência (ou não) do prêmio
 *   bônus fora do rateio segue pendente de regulamento (P17/3.2-3). Nada de
 *   prêmio inventado (D20).
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, duplaSenaRules);
}

/**
 * Confere a aposta pelo motor (docs/12 §2.6). Falha fechada adicional da
 * Dupla: sem `secondNumbers` no concurso não existe "2º sorteio = 0
 * acertos" — é payload inconsistente e o `check` lança `RangeError`.
 */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  if (draw.secondNumbers === undefined) {
    throw new RangeError(
      `check(): concurso ${draw.contest} da Dupla Sena sem o 2º sorteio (falha fechada)`,
    );
  }
  return checkNumericBet(bet, draw, duplaSenaRules);
}

/** Contrato estático da Dupla Sena (docs/07 §6; preço verificado em 2026-11-12). */
export const duplaSenaRules: LotteryRules = {
  id: 'duplasena',
  universe: { min: 1, max: 50 },
  pick: { min: 6, max: 15 },
  drawSize: 6,
  // Faixas por sorteio (docs/12 §2.6): 4 em cada um, com `draw` explícito.
  // `tier` (P16 FECHADO pelas fixtures 3030/2940): 1–4 = 1º sorteio, 5–8 = 2º sorteio.
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 6, draw: 1, label: 'Sena — 1º sorteio' },
    { kind: 'hits', tier: 2, hits: 5, draw: 1, label: 'Quina — 1º sorteio' },
    { kind: 'hits', tier: 3, hits: 4, draw: 1, label: 'Quadra — 1º sorteio' },
    { kind: 'hits', tier: 4, hits: 3, draw: 1, label: 'Terno — 1º sorteio' },
    { kind: 'hits', tier: 5, hits: 6, draw: 2, label: 'Sena — 2º sorteio' },
    { kind: 'hits', tier: 6, hits: 5, draw: 2, label: 'Quina — 2º sorteio' },
    { kind: 'hits', tier: 7, hits: 4, draw: 2, label: 'Quadra — 2º sorteio' },
    { kind: 'hits', tier: 8, hits: 3, draw: 2, label: 'Terno — 2º sorteio' },
  ],
  // Preço da aposta simples (6 dezenas): R$ 3,00 = 300 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO na página oficial (docs/07 §6).
  price: {
    value: 300,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/duplasena',
  },
  validate: validateBet,
  check: checkBet,
};
