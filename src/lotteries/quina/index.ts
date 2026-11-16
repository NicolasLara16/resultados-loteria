/**
 * Módulo da Quina (docs/12 §3, D32/D34): metadados de rota/tema + `rules` +
 * bloco de dados completo (`schema`/`adapt`/`adaptCommunity`/`drawSchema`/
 * `snapshotSchema`/`assertConsistency`).
 *
 * Habilitada neste PR (D34 / docs/15 §8): regras + oráculo, fixtures reais,
 * schema/adapter, volante/páginas e E2E fechados. É o único toque em
 * `src/lotteries/**` desta entrega de front-end.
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

/** Bloco de dados completo (D32), habilitado no PR da Quina (D34). */
export const quinaModule: LotteryModule = {
  id: 'quina',
  slug: 'quina',
  name: 'Quina',
  enabled: true,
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
