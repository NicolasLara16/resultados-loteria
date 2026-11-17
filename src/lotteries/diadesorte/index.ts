/**
 * Módulo da Dia de Sorte (docs/12 §3, D32/D34): metadados de rota/tema +
 * `rules` + `months.ts` (tabela do Mês da Sorte, D15) + bloco de dados
 * completo (Ciclo 3.2-3: `schema`/`adapt`/`adaptCommunity`/`drawSchema`/
 * `snapshotSchema`/`assertConsistency`), com `enabled: false` (D34 — a
 * habilitação só ocorre no PR completo, 3.2-5).
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { diaDeSorteRules } from './rules';
import {
  CaixaDiaDeSortePayloadSchema,
  DiaDeSorteDrawSchema,
  DiaDeSorteSnapshotSchema,
} from './schema';
import {
  adaptCaixaDiaDeSorte,
  adaptCommunityDiaDeSorte,
  assertDiaDeSorteConsistency,
} from './adapter';

export { diaDeSorteRules, validateBet, checkBet } from './rules';
export { MONTHS, monthIdFromLabel, monthLabel, normalizeMonthLabel } from './months';
export {
  CaixaDiaDeSortePayloadSchema,
  CommunityDiaDeSortePayloadSchema,
  DiaDeSorteDrawSchema,
  DiaDeSorteSnapshotSchema,
} from './schema';
export {
  adaptCaixaDiaDeSorte,
  adaptCommunityDiaDeSorte,
  assertDiaDeSorteConsistency,
  monthExtraFromLabel,
  resolveDiaDeSorteTier,
} from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaDiaDeSorte(raw, source, opts);
}

/** Bloco de dados completo (D32), ainda com `enabled: false` (D34). */
export const diaDeSorteModule: LotteryModule = {
  id: 'diadesorte',
  slug: 'dia-de-sorte',
  name: 'Dia de Sorte',
  enabled: false,
  theme: { token: 'lottery-dia-de-sorte' },
  seo: {
    title: 'Dia de Sorte',
    description: 'Resultados e conferência de apostas da Dia de Sorte, direto no navegador.',
  },
  rules: diaDeSorteRules,
  schema: CaixaDiaDeSortePayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityDiaDeSorte,
  drawSchema: DiaDeSorteDrawSchema,
  snapshotSchema: DiaDeSorteSnapshotSchema,
  assertConsistency: assertDiaDeSorteConsistency,
};
