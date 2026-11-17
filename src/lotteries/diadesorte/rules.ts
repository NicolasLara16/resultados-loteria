/**
 * Regras da Dia de Sorte (docs/07 §8; docs/12 §2.2, §2.7, D31): CONFIGURAÇÃO
 * apenas — toda a lógica vive no motor genérico `core/check.ts`.
 *
 * - Domínio PURO, importável pelo Client Component do conferidor.
 * - 7 a 15 dezenas dentre 1 a 31 (dias do mês) + 1 Mês da Sorte OBRIGATÓRIO
 *   (id 1–12, D15). Sorteio: 7 dezenas + 1 mês.
 * - Faixas: 7, 6, 5, 4 acertos + faixa Mês da Sorte. O mês acertado rende
 *   `games = C(n, 7)` prêmios (D33: aposta múltipla = soma das simples, e
 *   cada jogo simples leva o mesmo mês; P17 confirma no regulamento antes da
 *   habilitação).
 * - O `check` compara IDS, nunca strings (D15): o rótulo do payload
 *   (`"Março"`) vira id 1–12 no adapter (3.2-3) via `months.ts`.
 * - **P16 — numeração de faixas CONFIRMADA pela fixture F1 (docs/12 §6):**
 *   o `listaRateioPremio` real do concurso 1344 (capturado em 17/11/2026,
 *   `tests/fixtures/diadesorte/1344.caixa.json`) traz 5 faixas — 1–4 =
 *   7/6/5/4 acertos e **5 = "Mês da Sorte"** (última), exatamente a numeração
 *   usada abaixo. O fechamento formal do P16 fica no adapter (3.2-3). Até lá
 *   os testes usam concursos `parcial` (docs/12 §2.2).
 */

import type { Bet, CheckOutcome, DrawResult, LotteryRules, ValidationError } from '../core/types';
import { checkNumericBet, validateNumericBet } from '../core/check';

/** Valida a aposta pelo motor (todos os erros, mensagens pt-BR). */
export function validateBet(
  bet: Bet,
): { valid: true } | { valid: false; errors: ValidationError[] } {
  return validateNumericBet(bet, diaDeSorteRules);
}

/** Confere a aposta pelo motor (docs/12 §2.1; extra por id, D15). */
export function checkBet(bet: Bet, draw: DrawResult): CheckOutcome {
  return checkNumericBet(bet, draw, diaDeSorteRules);
}

/** Contrato estático da Dia de Sorte (docs/07 §8; preço verificado em 2026-11-12). */
export const diaDeSorteRules: LotteryRules = {
  id: 'diadesorte',
  universe: { min: 1, max: 31 },
  pick: { min: 7, max: 15 },
  drawSize: 7,
  // Mês da Sorte OBRIGATÓRIO (1 mês), id 1–12 (D15); tabela em `months.ts`.
  extra: { kind: 'month', min: 1, max: 1, universe: { min: 1, max: 12 } },
  // `tier` (P16 FECHADO pelas fixtures 1/1343/1344): 1–4 = acertos, 5 = Mês da Sorte.
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 7, label: '7 acertos' },
    { kind: 'hits', tier: 2, hits: 6, label: '6 acertos' },
    { kind: 'hits', tier: 3, hits: 5, label: '5 acertos' },
    { kind: 'hits', tier: 4, hits: 4, label: '4 acertos' },
    { kind: 'extra', tier: 5, label: 'Mês da Sorte' },
  ],
  // Preço da aposta simples (7 dezenas): R$ 2,50 = 250 centavos (D27).
  // `validFrom` = data da VERIFICAÇÃO (docs/07 §8). A página oficial da
  // modalidade listada no docs/01 §7 é a fonte (a landing não consta lá).
  price: {
    value: 250,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/Paginas/Dia-de-Sorte.aspx',
  },
  validate: validateBet,
  check: checkBet,
};
