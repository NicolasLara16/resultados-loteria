/**
 * Módulo da Lotofácil (docs/12 §3, D32/D34): metadados de rota/tema + `rules` +
 * bloco de dados completo (`schema`/`adapt`/`adaptCommunity`/`drawSchema`/
 * `snapshotSchema`/`assertConsistency`).
 *
 * Habilitada neste PR (D34 / docs/15 §8.3): regras + oráculo, fixtures reais,
 * schema/adapter, volante/páginas e E2E fechados. É o único toque em
 * `src/lotteries/**` desta entrega de front-end (D34: uma modalidade por PR).
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { lotofacilRules } from './rules';
import {
  CaixaLotofacilPayloadSchema,
  LotofacilDrawSchema,
  LotofacilSnapshotSchema,
} from './schema';
import {
  adaptCaixaLotofacil,
  adaptCommunityLotofacil,
  assertLotofacilConsistency,
} from './adapter';

export { lotofacilRules, validateBet, checkBet } from './rules';
export {
  CaixaLotofacilPayloadSchema,
  CommunityLotofacilPayloadSchema,
  LotofacilDrawSchema,
  LotofacilSnapshotSchema,
} from './schema';
export {
  adaptCaixaLotofacil,
  adaptCommunityLotofacil,
  assertLotofacilConsistency,
} from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaLotofacil(raw, source, opts);
}

/** Bloco de dados completo (D32), habilitado no PR da Lotofácil (D34). */
export const lotofacilModule: LotteryModule = {
  id: 'lotofacil',
  slug: 'lotofacil',
  name: 'Lotofácil',
  enabled: true,
  theme: { token: 'lottery-lotofacil' },
  seo: {
    title: 'Lotofácil',
    description: 'Resultados e conferência de apostas da Lotofácil, direto no navegador.',
  },
  rules: lotofacilRules,
  schema: CaixaLotofacilPayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityLotofacil,
  drawSchema: LotofacilDrawSchema,
  snapshotSchema: LotofacilSnapshotSchema,
  assertConsistency: assertLotofacilConsistency,
};
