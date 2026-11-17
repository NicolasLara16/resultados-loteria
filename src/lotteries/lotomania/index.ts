/**
 * Módulo da Lotomania (docs/12 §3, D32/D34): metadados de rota/tema + `rules`
 * + `mirrorBet` (Ciclo 3.1-A) + bloco de dados completo (Ciclo 3.1-B:
 * `schema`/`adapt`/`adaptCommunity`/`drawSchema`/`snapshotSchema`/
 * `assertConsistency`). `enabled: true` (PR 3 do 3.1-5, D34): habilitada com o
 * pacote completo — volante por `rules` (grade 10×10, "00" no fim), páginas,
 * snapshot de E2E do concurso 2997 e suíte E2E/axe/sentinela (op-front).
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

/** Bloco de dados completo (D32), habilitado no PR 3 do 3.1-5 (D34). */
export const lotomaniaModule: LotteryModule = {
  id: 'lotomania',
  slug: 'lotomania',
  name: 'Lotomania',
  enabled: true,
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
