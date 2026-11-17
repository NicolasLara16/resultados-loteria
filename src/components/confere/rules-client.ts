/**
 * Mapa de regras disponível NO CLIENTE (docs/00 §3.3, revisão adm-eng):
 * importa APENAS módulos de regras puros (`lotteries/<id>/rules`) — NUNCA
 * `registry.ts`, `schema.ts` ou `adapter.ts`, que arrastariam zod e o
 * restante do domínio para o bundle do conferidor.
 * Adicionar modalidade: nova entrada aqui (o registry continua sendo a fonte
 * das rotas no servidor).
 */

import type { Bet, LotteryId, LotteryRules } from '@/lotteries/core/types';
import { megaSenaRules } from '@/lotteries/megasena/rules';
// PR Quina (D34 / docs/15 §8.1): SÓ o rules puro da modalidade — nunca
// registry/schema/adapter/caixa-schema (regra de lint do cliente).
import { quinaRules } from '@/lotteries/quina/rules';
// PR Lotofácil (D34 / docs/15 §8.3): idem — SÓ o rules puro.
import { lotofacilRules } from '@/lotteries/lotofacil/rules';
// PR Lotomania (D34 / docs/15 §8.4 + §6.1): rules puro + a aposta-espelho
// (docs/12 §2.5), ambos exportados pelo MESMO módulo puro de regras.
import { lotomaniaRules, mirrorBet as mirrorBetLotomania } from '@/lotteries/lotomania/rules';

const REGRAS_CLIENTE: Partial<Record<LotteryId, LotteryRules>> = {
  megasena: megaSenaRules,
  quina: quinaRules,
  lotofacil: lotofacilRules,
  lotomania: lotomaniaRules,
};

/** Regras da modalidade para uso no cliente; undefined se não implementada. */
export function getRulesForClient(lotteryId: LotteryId): LotteryRules | undefined {
  return REGRAS_CLIENTE[lotteryId];
}

/**
 * Aposta-espelho (docs/12 §2.5; botão "Aposta-espelho" do docs/15 §6.1):
 * função pura da modalidade que a tem (Lotomania); undefined nas demais —
 * a UI NUNCA calcula o complemento por conta própria (D42: fonte única).
 */
export function getMirrorForClient(lotteryId: LotteryId): ((bet: Bet) => Bet) | undefined {
  if (lotteryId === 'lotomania') return mirrorBetLotomania;
  return undefined;
}
