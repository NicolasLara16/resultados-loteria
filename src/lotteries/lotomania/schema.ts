/**
 * Schemas Zod da Lotomania (docs/12 §4.1, D32), construídos pelas fábricas de
 * `core/caixa-schema.ts`.
 *
 * Derivados das fixtures reais em `tests/fixtures/lotomania/` (`2997` caixa/
 * guidi/loteriascaixa e `1`). Campos usados são estritos; desconhecidos são
 * ignorados (`looseObject`, P8).
 *
 * Especificidades (D13): dezenas são strings de 2 dígitos `"00".."99"` — o
 * universo do `Draw` normalizado é 0..99, com "00" → 0.
 */

import { z } from 'zod';

import {
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';
import { lotomaniaRules } from './rules';

export { toDomainDraw };

export const CaixaLotomaniaPayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'LOTOMANIA',
  drawSize: lotomaniaRules.drawSize,
});

export type CaixaLotomaniaPayload = z.infer<typeof CaixaLotomaniaPayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1). */
export const CommunityLotomaniaPayloadSchema = makeCommunityPayloadSchema({
  loteria: 'lotomania',
  drawSize: lotomaniaRules.drawSize,
});

export type CommunityLotomaniaPayload = z.infer<typeof CommunityLotomaniaPayloadSchema>;

/** `Draw` normalizado da Lotomania — valida o snapshot na leitura (D23). */
export const LotomaniaDrawSchema = makeDrawSchema({
  lottery: 'lotomania',
  universe: lotomaniaRules.universe,
  drawSize: lotomaniaRules.drawSize,
  maxTiers: lotomaniaRules.prizeTiers.length,
});

export type LotomaniaDrawNormalized = z.infer<typeof LotomaniaDrawSchema>;

/** Snapshot `draws.json` da Lotomania (docs/09 §1.3). */
export const LotomaniaSnapshotSchema = makeSnapshotSchema('lotomania', LotomaniaDrawSchema);

export type LotomaniaDrawSnapshot = z.infer<typeof LotomaniaSnapshotSchema>;
