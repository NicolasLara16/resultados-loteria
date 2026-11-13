import { combinations } from '@/lotteries/core/combinatorics';

import type { VolanteModalityConfig } from './config';

/**
 * PROVISÓRIO (substituto do `countGames` do N2): nº de jogos simples
 * equivalentes pelas fórmulas oficiais do docs/11 §4.1, derivadas da config
 * estrutural. QUANDO o N2 entregar `countGames(bet, rules)` em
 * `src/lotteries/core/check.ts`, este módulo é apagado e o painel passa a
 * consumir a função do domínio (única fonte de verdade).
 *
 * Pré-condições (a UI só chama com aposta dentro da faixa):
 * - `dezenas.length` entre pick.min e pick.max;
 * - trevos entre extra.min e extra.max (+Milionária).
 */

export function jogosEquivalentes(
  cfg: VolanteModalityConfig,
  dezenas: readonly number[],
  trevos = 0,
): number {
  if (dezenas.length < cfg.pick.min || dezenas.length > cfg.pick.max) return 0;
  if (cfg.extra?.kind === 'trevos' && (trevos < cfg.extra.min || trevos > cfg.extra.max)) return 0;

  if (cfg.extra?.kind === 'trevos') {
    // +Milionária: C(n, 6) × C(t, 2) (docs/11 §4.1).
    return combinations(dezenas.length, cfg.gameSize) * combinations(trevos, 2);
  }
  if (cfg.pick.min === cfg.pick.max) {
    // Lotomania (50 fixo) e Timemania (10 fixo): preço fixo, 1 jogo.
    return 1;
  }
  // Mega, Lotofácil, Quina, Dupla Sena, Dia de Sorte: C(n, g).
  return combinations(dezenas.length, cfg.gameSize);
}

/** Preço total em CENTAVOS = jogos × preço base (D27). 0 quando inválido. */
export function precoEmCentavos(
  cfg: VolanteModalityConfig,
  dezenas: readonly number[],
  trevos = 0,
): number {
  return jogosEquivalentes(cfg, dezenas, trevos) * cfg.price.baseCents;
}
