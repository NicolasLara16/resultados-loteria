/**
 * Módulo da Lotomania (docs/12 §3, D32/D34): metadados de rota/tema + `rules`
 * + `mirrorBet` (Ciclo 3.1-A) + bloco de dados completo (Ciclo 3.1-B:
 * `schema`/`adapt`/`adaptCommunity`/`drawSchema`/`snapshotSchema`/
 * `assertConsistency`). `enabled: false` (D34): a habilitação só ocorre no PR
 * completo (volante, páginas e E2E do op-front), na 3.1-5.
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { lotomaniaRules } from './rules';
import {
  CaixaLotomaniaPayloadSchema,
  LotomaniaDrawSchema,
  LotomaniaSnapshotSchema,
} from './schema';
import {
  adaptCaixaLotomania,
  adaptCommunityLotomania,
  assertLotomaniaConsistency,
} from './adapter';

export { lotomaniaRules, mirrorBet, validateBet, checkBet } from './rules';
export {
  CaixaLotomaniaPayloadSchema,
  CommunityLotomaniaPayloadSchema,
  LotomaniaDrawSchema,
  LotomaniaSnapshotSchema,
} from './schema';
export {
  adaptCaixaLotomania,
  adaptCommunityLotomania,
  assertLotomaniaConsistency,
} from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaLotomania(raw, source, opts);
}

/** Bloco de dados completo (D32), ainda com `enabled: false` (D34). */
export const lotomaniaModule: LotteryModule = {
  id: 'lotomania',
  slug: 'lotomania',
  name: 'Lotomania',
  enabled: false,
  theme: { token: 'lottery-lotomania' },
  seo: {
    title: 'Lotomania',
    description: 'Resultados e conferência de apostas da Lotomania, direto no navegador.',
  },
  rules: lotomaniaRules,
  schema: CaixaLotomaniaPayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityLotomania,
  drawSchema: LotomaniaDrawSchema,
  snapshotSchema: LotomaniaSnapshotSchema,
  assertConsistency: assertLotomaniaConsistency,
};
