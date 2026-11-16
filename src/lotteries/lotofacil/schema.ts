/**
 * Schemas Zod da Lotofácil (docs/12 §4.1, D32), construídos pelas fábricas de
 * `core/caixa-schema.ts`.
 *
 * Derivados das fixtures reais em `tests/fixtures/lotofacil/` (`3826`, `3769`,
 * `3780`, `3825` e `1`). Campos usados são estritos; desconhecidos são
 * ignorados (`looseObject`, P8).
 */

import { z } from 'zod';

import {
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';
import { lotofacilRules } from './rules';

export { toDomainDraw };

export const CaixaLotofacilPayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'LOTOFACIL',
  drawSize: lotofacilRules.drawSize,
});

export type CaixaLotofacilPayload = z.infer<typeof CaixaLotofacilPayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1). */
export const CommunityLotofacilPayloadSchema = makeCommunityPayloadSchema({
  loteria: 'lotofacil',
  drawSize: lotofacilRules.drawSize,
});

export type CommunityLotofacilPayload = z.infer<typeof CommunityLotofacilPayloadSchema>;

/** `Draw` normalizado da Lotofácil — valida o snapshot na leitura (D23). */
export const LotofacilDrawSchema = makeDrawSchema({
  lottery: 'lotofacil',
  universe: lotofacilRules.universe,
  drawSize: lotofacilRules.drawSize,
  maxTiers: lotofacilRules.prizeTiers.length,
});

export type LotofacilDrawNormalized = z.infer<typeof LotofacilDrawSchema>;

/** Snapshot `draws.json` da Lotofácil (docs/09 §1.3). */
export const LotofacilSnapshotSchema = makeSnapshotSchema('lotofacil', LotofacilDrawSchema);

export type LotofacilDrawSnapshot = z.infer<typeof LotofacilSnapshotSchema>;
