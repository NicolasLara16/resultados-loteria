/**
 * Módulo da Timemania (docs/12 §3, D32/D34): metadados de rota/tema + `rules`
 * + bloco de dados completo (Ciclo 3.2-3: `schema`/`adapt`/`adaptCommunity`/
 * `drawSchema`/`snapshotSchema`/`assertConsistency`), com `enabled: false`
 * (D34). SEM `teams.ts`: a lista oficial dos 80 times (F7) fechou como
 * PENDÊNCIA (docs/12 §6.1), então o módulo entra só com resultados/histórico
 * (time como rótulo normalizado do payload, id 0 = sentinela P15) e a
 * conferência por time fica BLOQUEADA até a F7. Nada de lista de memória.
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { DrawResult, DrawSource, LotteryModule } from '../core/types';
import { timemaniaRules } from './rules';
import {
  CaixaTimemaniaPayloadSchema,
  TimemaniaDrawSchema,
  TimemaniaSnapshotSchema,
} from './schema';
import {
  adaptCaixaTimemania,
  adaptCommunityTimemania,
  assertTimemaniaConsistency,
} from './adapter';

export { timemaniaRules, validateBet, checkBet } from './rules';
export {
  CaixaTimemaniaPayloadSchema,
  CommunityTimemaniaPayloadSchema,
  TimemaniaDrawSchema,
  TimemaniaSnapshotSchema,
} from './schema';
export {
  adaptCaixaTimemania,
  adaptCommunityTimemania,
  assertTimemaniaConsistency,
  resolveTimemaniaTier,
  teamExtraFromLabel,
} from './adapter';

/** Adapter padrão do módulo: formato bruto da CAIXA (e do espelho guidi). */
function adapt(raw: unknown, source: DrawSource, opts?: { nowIso?: string }): DrawResult {
  return adaptCaixaTimemania(raw, source, opts);
}

/** Bloco de dados completo (D32), ainda com `enabled: false` (D34). */
export const timemaniaModule: LotteryModule = {
  id: 'timemania',
  slug: 'timemania',
  name: 'Timemania',
  enabled: false,
  theme: { token: 'lottery-timemania' },
  seo: {
    title: 'Timemania',
    description: 'Resultados e conferência de apostas da Timemania, direto no navegador.',
  },
  rules: timemaniaRules,
  schema: CaixaTimemaniaPayloadSchema,
  adapt,
  adaptCommunity: adaptCommunityTimemania,
  drawSchema: TimemaniaDrawSchema,
  snapshotSchema: TimemaniaSnapshotSchema,
  assertConsistency: assertTimemaniaConsistency,
};
