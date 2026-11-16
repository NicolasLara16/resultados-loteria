/**
 * Módulo da Mega-Sena (docs/00 §4/P4; docs/06 §1): o PRIMEIRO `LotteryModule`
 * completo — metadados de rota/tema + `rules`, `schema` e `adapt` (R4 fecha
 * aqui: enabled ⇒ contrato completo, com `rules.id === id`).
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { megaSenaRules } from './rules';
import { CaixaMegaSenaPayloadSchema, DrawSchema, DrawSnapshotSchema } from './schema';
import { adaptCaixaMegaSena, adaptCommunityMegaSena, assertDrawConsistency } from './adapter';

export { megaSenaRules } from './rules';
export {
  CaixaMegaSenaPayloadSchema,
  CommunityMegaSenaPayloadSchema,
  DrawSchema,
  DrawSnapshotSchema,
} from './schema';
export {
  adaptCaixaMegaSena,
  adaptCommunityMegaSena,
  assertDrawConsistency,
  ConsistencyError,
} from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaMegaSena(raw, source, opts);
}

/** Bloco de dados completo (D32): despacho pelo registry, sem import direto. */
export const megaSenaModule: LotteryModule = {
  id: 'megasena',
  slug: 'mega-sena',
  name: 'Mega-Sena',
  enabled: true,
  theme: { token: 'lottery-mega-sena' },
  seo: {
    title: 'Mega-Sena',
    description: 'Resultados e conferência de apostas da Mega-Sena, direto no navegador.',
  },
  rules: megaSenaRules,
  schema: CaixaMegaSenaPayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityMegaSena,
  drawSchema: DrawSchema,
  snapshotSchema: DrawSnapshotSchema,
  assertConsistency: assertDrawConsistency,
};
