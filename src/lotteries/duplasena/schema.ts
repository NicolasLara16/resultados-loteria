/**
 * Schemas Zod da Dupla Sena (docs/12 §4.1, D32), construídos pelas fábricas
 * de `core/caixa-schema.ts`.
 *
 * Derivados das fixtures reais em `tests/fixtures/duplasena/` (`3030`
 * caixa/guidi/loteriascaixa, `2940` (Dupla de Páscoa 2026) e `1` — concurso 1
 * de 06/11/2001). Campos usados são estritos; desconhecidos são ignorados
 * (`looseObject`, P8).
 *
 * Especificidades:
 * - DOIS sorteios por concurso: `listaDezenas` (1º) e
 *   `listaDezenasSegundoSorteio` (2º), 6 dezenas cada (obrigatórios no
 *   payload bruto — fail-closed); `dezenasSorteadasOrdemSorteio` traz 12
 *   entradas (ordem física dos dois sorteios concatenados).
 * - No espelho comunitário, `dezenas`/`dezenasOrdemSorteio` têm 12 entradas:
 *   as 6 primeiras são o 1º sorteio e as 6 últimas o 2º (formato confirmado
 *   pela fixture 3030.loteriascaixa).
 */

import { z } from 'zod';

import {
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';
import { duplaSenaRules } from './rules';

export { toDomainDraw };

export const CaixaDuplaSenaPayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'DUPLA_SENA',
  drawSize: duplaSenaRules.drawSize,
  secondDraw: true,
  ordemSize: duplaSenaRules.drawSize * 2,
});

export type CaixaDuplaSenaPayload = z.infer<typeof CaixaDuplaSenaPayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1): 12 dezenas. */
export const CommunityDuplaSenaPayloadSchema = makeCommunityPayloadSchema({
  loteria: 'duplasena',
  drawSize: duplaSenaRules.drawSize * 2,
});

export type CommunityDuplaSenaPayload = z.infer<typeof CommunityDuplaSenaPayloadSchema>;

/** `Draw` normalizado da Dupla Sena — valida o snapshot na leitura (D23). */
export const DuplaSenaDrawSchema = makeDrawSchema({
  lottery: 'duplasena',
  universe: duplaSenaRules.universe,
  drawSize: duplaSenaRules.drawSize,
  maxTiers: duplaSenaRules.prizeTiers.length,
  secondDraw: true,
});

export type DuplaSenaDrawNormalized = z.infer<typeof DuplaSenaDrawSchema>;

/** Snapshot `draws.json` da Dupla Sena (docs/09 §1.3). */
export const DuplaSenaSnapshotSchema = makeSnapshotSchema('duplasena', DuplaSenaDrawSchema);

export type DuplaSenaDrawSnapshot = z.infer<typeof DuplaSenaSnapshotSchema>;
