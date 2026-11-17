/**
 * Schemas Zod da Dia de Sorte (docs/12 §4.1, D32), construídos pelas fábricas
 * de `core/caixa-schema.ts`.
 *
 * Derivados das fixtures reais em `tests/fixtures/diadesorte/` (`1344` e
 * `1343` caixa/guidi/loteriascaixa e `1` — concurso 1 de 19/05/2018). Campos
 * usados são estritos; desconhecidos são ignorados (`looseObject`, P8).
 *
 * Especificidade: `nomeTimeCoracaoMesSorte` traz o MÊS da sorte — por NOME
 * (`"Março"`, `1344`) ou pelo NÚMERO em texto (`"2"`, concurso 1 de 2018); o
 * adapter normaliza os dois para id 1–12 via `months.ts` (D15).
 */

import { z } from 'zod';

import {
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../core/caixa-schema';
import { diaDeSorteRules } from './rules';

export { toDomainDraw };

export const CaixaDiaDeSortePayloadSchema = makeCaixaPayloadSchema({
  tipoJogo: 'DIA_DE_SORTE',
  drawSize: diaDeSorteRules.drawSize,
});

export type CaixaDiaDeSortePayload = z.infer<typeof CaixaDiaDeSortePayloadSchema>;

/** Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1). */
export const CommunityDiaDeSortePayloadSchema = makeCommunityPayloadSchema({
  loteria: 'diadesorte',
  drawSize: diaDeSorteRules.drawSize,
});

export type CommunityDiaDeSortePayload = z.infer<typeof CommunityDiaDeSortePayloadSchema>;

/** `Draw` normalizado da Dia de Sorte — valida o snapshot na leitura (D23). */
export const DiaDeSorteDrawSchema = makeDrawSchema({
  lottery: 'diadesorte',
  universe: diaDeSorteRules.universe,
  drawSize: diaDeSorteRules.drawSize,
  maxTiers: diaDeSorteRules.prizeTiers.length,
  extraKind: 'month',
});

export type DiaDeSorteDrawNormalized = z.infer<typeof DiaDeSorteDrawSchema>;

/** Snapshot `draws.json` da Dia de Sorte (docs/09 §1.3). */
export const DiaDeSorteSnapshotSchema = makeSnapshotSchema('diadesorte', DiaDeSorteDrawSchema);

export type DiaDeSorteDrawSnapshot = z.infer<typeof DiaDeSorteSnapshotSchema>;
