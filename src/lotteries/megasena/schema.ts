/**
 * Schemas Zod da Mega-Sena (docs/09 §1.1 e §1.3; docs/12 §4.1), construídos
 * pelas fábricas de `core/caixa-schema.ts`.
 *
 * Regra: campos USADOS são estritos; campos DESCONHECIDOS são ignorados
 * (`looseObject`, não `strict()`).
 */

import { z } from 'zod';

import {
  CaixaRateioSchema,
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';

export { CaixaRateioSchema, toDomainDraw };

export const CaixaMegaSenaPayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'MEGA_SENA',
  drawSize: 6,
});

export type CaixaMegaSenaPayload = z.infer<typeof CaixaMegaSenaPayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1). */
export const CommunityMegaSenaPayloadSchema = makeCommunityPayloadSchema({
  loteria: 'megasena',
  drawSize: 6,
});

export type CommunityMegaSenaPayload = z.infer<typeof CommunityMegaSenaPayloadSchema>;

/** `Draw` normalizado (docs/09 §1.2) — valida o snapshot na leitura (D23). */
export const DrawSchema = makeDrawSchema({
  lottery: 'megasena',
  universe: { min: 1, max: 60 },
  drawSize: 6,
  maxTiers: 3,
});

export type DrawNormalized = z.infer<typeof DrawSchema>;

/** Snapshot `draws.json` (docs/09 §1.3): ordem crescente de contest, sem lacunas. */
export const DrawSnapshotSchema = makeSnapshotSchema('megasena', DrawSchema);

export type DrawSnapshot = z.infer<typeof DrawSnapshotSchema>;
