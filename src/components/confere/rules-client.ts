/**
 * Mapa de regras disponível NO CLIENTE (docs/00 §3.3, revisão adm-eng):
 * importa APENAS módulos de regras puros (`lotteries/<id>/rules`) — NUNCA
 * `registry.ts`, `schema.ts` ou `adapter.ts`, que arrastariam zod e o
 * restante do domínio para o bundle do conferidor.
 * Adicionar modalidade: nova entrada aqui (o registry continua sendo a fonte
 * das rotas no servidor).
 */

import type { LotteryId, LotteryRules } from '@/lotteries/core/types';
import { megaSenaRules } from '@/lotteries/megasena/rules';

const REGRAS_CLIENTE: Partial<Record<LotteryId, LotteryRules>> = {
  megasena: megaSenaRules,
};

/** Regras da modalidade para uso no cliente; undefined se não implementada. */
export function getRulesForClient(lotteryId: LotteryId): LotteryRules | undefined {
  return REGRAS_CLIENTE[lotteryId];
}
