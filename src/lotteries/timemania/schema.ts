/**
 * Schemas Zod da Timemania (docs/12 §4.1, D32), construídos pelas fábricas de
 * `core/caixa-schema.ts`.
 *
 * Derivados das fixtures reais em `tests/fixtures/timemania/` (`2466`
 * caixa/guidi/loteriascaixa e `1` — concurso 1 de 01/03/2008). Campos usados
 * são estritos; desconhecidos são ignorados (`looseObject`, P8).
 *
 * Especificidades: `nomeTimeCoracaoMesSorte` traz o Time do Coração sorteado
 * (ex.: `"GUARANI          /SP"`, com espaços internos — o adapter normaliza
 * os espaços e grava `id: 0` (sentinela P15/F7) até existir a lista oficial
 * dos 80 times (`teams.ts`), por isso `extraIdMin: 0`.
 */

import { z } from 'zod';

import {
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';
import { timemaniaRules } from './rules';

export { toDomainDraw };

export const CaixaTimemaniaPayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'TIMEMANIA',
  drawSize: timemaniaRules.drawSize,
});

export type CaixaTimemaniaPayload = z.infer<typeof CaixaTimemaniaPayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1). */
export const CommunityTimemaniaPayloadSchema = makeCommunityPayloadSchema({
  loteria: 'timemania',
  drawSize: timemaniaRules.drawSize,
});

export type CommunityTimemaniaPayload = z.infer<typeof CommunityTimemaniaPayloadSchema>;

/** `Draw` normalizado da Timemania — valida o snapshot na leitura (D23). */
export const TimemaniaDrawSchema = makeDrawSchema({
  lottery: 'timemania',
  universe: timemaniaRules.universe,
  drawSize: timemaniaRules.drawSize,
  maxTiers: timemaniaRules.prizeTiers.length,
  extraKind: 'team',
  extraIdMin: 0, // sentinela P15/F7: time sem mapeamento até a lista oficial
});

export type TimemaniaDrawNormalized = z.infer<typeof TimemaniaDrawSchema>;

/** Snapshot `draws.json` da Timemania (docs/09 §1.3). */
export const TimemaniaSnapshotSchema = makeSnapshotSchema('timemania', TimemaniaDrawSchema);

export type TimemaniaDrawSnapshot = z.infer<typeof TimemaniaSnapshotSchema>;
