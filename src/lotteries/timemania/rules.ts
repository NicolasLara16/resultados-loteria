/**
 * Regras da Timemania (docs/07 §7; docs/12 §2.2, §2.7, D31): CONFIGURAÇÃO
 * apenas — toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - Aposta FIXA de 10 dezenas (`pick 10–10`) dentre 1 a 80 + 1 Time do
 *   Coração OBRIGATÓRIO (id 1–80, D15). Sorteio: 7 dezenas + 1 time.
 * - Jogo simples = 10 ≠ sorteio = 7 (R1): a aposta simples é inteira e rende
 *   EXATAMENTE a faixa igual a `k` — só premia com k ≥ 3 (7, 6, 5, 4, 3
 *   acertos). A faixa extra (Time do Coração) vale `games` = 1 prêmio quando
 *   `bet.extra === draw.extra.id` (D33; a aposta da Timemania é sempre
 *   simples, mas a regra é a mesma do motor).
 * - **D15/P15 (pendência F7):** o id do time é a posição na LISTA OFICIAL de
 *   80 times — que ainda não existe no repositório e NÃO pode ser inventada
 *   (docs/12 §2.7). Os testes desta etapa usam ids de teste arbitrários
 *   (iguais na aposta e no concurso); o mapeamento rótulo → id real entra no
 *   adapter (3.2-3) com `teams.ts` construído só depois da captura F7. Nada
 *   de nome de time de memória (D34: a Timemania só habilita com F7).
 * - **P16 — numeração de faixas CONFIRMADA pela fixture F1 (docs/12 §6):**
 *   o `listaRateioPremio` real do concurso 2466 (capturado em 17/11/2026,
 *   `tests/fixtures/timemania/2466.caixa.json`) traz 6 faixas — 1–5 =
 *   7/6/5/4/3 acertos e **6 = "Time do Coração"** (última), exatamente a
 *   numeração usada abaixo. O fechamento formal do P16 fica no adapter
 *   (3.2-3). Até lá os testes usam concursos `parcial` (docs/12 §2.2).
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, timemaniaRules);
}

/** Confere a aposta pelo motor (docs/12 §2.1; extra por id, D15).
 *
 * Guarda fail-closed (P15/F7): enquanto a lista oficial dos 80 times não
 * existir, o `Draw` da Timemania traz o time com `id: 0` (sentinela "sem
 * mapeamento") e conferir o Time do Coração seria desonesto — então o
 * `check` BLOQUEIA a conferência (RangeError) em vez de responder "time
 * errado" silenciosamente. Com a F7, o adapter passa a gravar o id real e a
 * guarda deixa de disparar. */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  if (draw.extra !== null && draw.extra.kind === 'team' && draw.extra.id === 0) {
    throw new RangeError(
      'check(): conferência do Time do Coração bloqueada até a lista oficial de 80 times (P15/F7)',
    );
  }
  return checkNumericBet(bet, draw, timemaniaRules);
}

/** Contrato estático da Timemania (docs/07 §7; preço verificado em 2026-11-12). */
export const timemaniaRules: LotteryRules = {
  id: 'timemania',
  universe: { min: 1, max: 80 },
  pick: { min: 10, max: 10 },
  drawSize: 7,
  // Time do Coração OBRIGATÓRIO (1 time), id 1–80 = posição na lista oficial
  // (D15/P15; a lista entra com a F7 — nada inventado).
  extra: { kind: 'team', min: 1, max: 1, universe: { min: 1, max: 80 } },
  // `tier` (P16 FECHADO pelas fixtures 1/2466): 1–5 = acertos, 6 = Time do Coração.
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 7, label: '7 acertos' },
    { kind: 'hits', tier: 2, hits: 6, label: '6 acertos' },
    { kind: 'hits', tier: 3, hits: 5, label: '5 acertos' },
    { kind: 'hits', tier: 4, hits: 4, label: '4 acertos' },
    { kind: 'hits', tier: 5, hits: 3, label: '3 acertos' },
    { kind: 'extra', tier: 6, label: 'Time do Coração' },
  ],
  // Preço da aposta (10 dezenas + 1 time): R$ 3,50 = 350 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO na página oficial (docs/07 §7).
  price: {
    value: 350,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/timemania',
  },
  validate: validateBet,
  check: checkBet,
};
