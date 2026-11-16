/**
 * Módulo da Quina (docs/12 §3, D32/D34): metadados de rota/tema + `rules` +
 * bloco de dados completo (`schema`/`adapt`/`adaptCommunity`/`drawSchema`/
 * `snapshotSchema`/`assertConsistency`).
 *
 * `enabled: false` (D34): a habilitação ocorre no fechamento do PR, junto
 * com o volante/E2E do op-front.
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { quinaRules } from './rules';
import { CaixaQuinaPayloadSchema, QuinaDrawSchema, QuinaSnapshotSchema } from './schema';
import { adaptCaixaQuina, adaptCommunityQuina, assertQuinaConsistency } from './adapter';

export { quinaRules, validateBet, checkBet } from './rules';
export {
  CaixaQuinaPayloadSchema,
  CommunityQuinaPayloadSchema,
  QuinaDrawSchema,
  QuinaSnapshotSchema,
} from './schema';
export { adaptCaixaQuina, adaptCommunityQuina, assertQuinaConsistency } from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaQuina(raw, source, opts);
}

/** Bloco de dados completo (D32), ainda com `enabled: false` (D34). */
export const quinaModule: LotteryModule = {
  id: 'quina',
  slug: 'quina',
  name: 'Quina',
  enabled: false,
  theme: { token: 'lottery-quina' },
  seo: {
    title: 'Quina',
    description: 'Resultados e conferência de apostas da Quina, direto no navegador.',
  },
  rules: quinaRules,
  schema: CaixaQuinaPayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityQuina,
  drawSchema: QuinaDrawSchema,
  snapshotSchema: QuinaSnapshotSchema,
  assertConsistency: assertQuinaConsistency,
};
