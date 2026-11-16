/**
 * Schemas Zod da Quina (docs/12 §4.1, D32), construídos pelas fábricas de
 * `core/caixa-schema.ts`.
 *
 * Derivados das fixtures reais em `tests/fixtures/quina/` (`7164`, `7043`,
 * `7051` e `1`). Campos usados são estritos; desconhecidos são ignorados
 * (`looseObject`, P8).
 */

import { z } from 'zod';

import {
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';
import { quinaRules } from './rules';

export { toDomainDraw };

export const CaixaQuinaPayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'QUINA',
  drawSize: quinaRules.drawSize,
});

export type CaixaQuinaPayload = z.infer<typeof CaixaQuinaPayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1). */
export const CommunityQuinaPayloadSchema = makeCommunityPayloadSchema({
  loteria: 'quina',
  drawSize: quinaRules.drawSize,
});

export type CommunityQuinaPayload = z.infer<typeof CommunityQuinaPayloadSchema>;

/** `Draw` normalizado da Quina — valida o snapshot na leitura (D23). */
export const QuinaDrawSchema = makeDrawSchema({
  lottery: 'quina',
  universe: quinaRules.universe,
  drawSize: quinaRules.drawSize,
  maxTiers: quinaRules.prizeTiers.length,
});

export type QuinaDrawNormalized = z.infer<typeof QuinaDrawSchema>;

/** Snapshot `draws.json` da Quina (docs/09 §1.3). */
export const QuinaSnapshotSchema = makeSnapshotSchema('quina', QuinaDrawSchema);

export type QuinaDrawSnapshot = z.infer<typeof QuinaSnapshotSchema>;
