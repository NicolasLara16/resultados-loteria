/**
 * Módulo da Dupla Sena (docs/12 §3, D32/D34): metadados de rota/tema +
 * `rules` + bloco de dados completo (Ciclo 3.2-3: `schema`/`adapt`/
 * `adaptCommunity`/`drawSchema`/`snapshotSchema`/`assertConsistency`), com
 * `enabled: false` (D34 — a habilitação só ocorre no PR completo, 3.2-5).
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { duplaSenaRules } from './rules';
import {
  CaixaDuplaSenaPayloadSchema,
  DuplaSenaDrawSchema,
  DuplaSenaSnapshotSchema,
} from './schema';
import {
  adaptCaixaDuplaSena,
  adaptCommunityDuplaSena,
  assertDuplaSenaConsistency,
} from './adapter';

export { duplaSenaRules, validateBet, checkBet } from './rules';
export {
  CaixaDuplaSenaPayloadSchema,
  CommunityDuplaSenaPayloadSchema,
  DuplaSenaDrawSchema,
  DuplaSenaSnapshotSchema,
} from './schema';
export {
  adaptCaixaDuplaSena,
  adaptCommunityDuplaSena,
  assertDuplaSenaConsistency,
  resolveDuplaSenaTier,
} from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaDuplaSena(raw, source, opts);
}

/** Bloco de dados completo (D32), ainda com `enabled: false` (D34). */
export const duplaSenaModule: LotteryModule = {
  id: 'duplasena',
  slug: 'dupla-sena',
  name: 'Dupla Sena',
  enabled: false,
  theme: { token: 'lottery-dupla-sena' },
  seo: {
    title: 'Dupla Sena',
    description: 'Resultados e conferência de apostas da Dupla Sena, direto no navegador.',
  },
  rules: duplaSenaRules,
  schema: CaixaDuplaSenaPayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityDuplaSena,
  drawSchema: DuplaSenaDrawSchema,
  snapshotSchema: DuplaSenaSnapshotSchema,
  assertConsistency: assertDuplaSenaConsistency,
};
