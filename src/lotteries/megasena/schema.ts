/**
 * Schemas Zod da Mega-Sena (docs/09 §1.1 e §1.3).
 *
 * Regra: campos USADOS são estritos; campos DESCONHECIDOS são ignorados
 * (`looseObject`, não `strict()`) — um campo novo da CAIXA não derruba a
 * ingestão, mas a mudança de um campo usado derruba (P8).
 *
 * O schema do payload foi derivado do payload REAL do concurso 3084
 * (servicebus2, coletado em 12/11/2026, fixture `tests/fixtures/megasena/
 * 3084.caixa.json`). O espelho `api.guidi.dev.br` usa o MESMO schema (formato
 * bruto idêntico, docs/01 §3.2). O espelho `loteriascaixa-api` tem formato
 * próprio (`CommunityMegaSenaPayloadSchema`), derivado do excerto real do
 * docs/01 §3.1 e da fixture `3084.loteriascaixa.json`.
 *
 * `DrawSchema`/`DrawSnapshotSchema` validam o SNAPSHOT na leitura (D23), além
 * da ingestão. Formato desconhecido de rateio parcial REJEITA (P2/falha
 * fechada): a heurística só aceita lista vazia ou totalmente zerada.
 */

import { z } from 'zod';

/** "06".."60" — o adapter converte para inteiro (D13). */
const Dezena = z.string().regex(/^\d{2}$/);
/** dd/MM/aaaa. */
const DataBR = z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/);
/** R$ em reais (float) — vira centavos inteiros no adapter (D27). */
const Dinheiro = z.number().min(0).max(1e12);

export const CaixaRateioSchema = z.looseObject({
  faixa: z.number().int().min(1).max(10),
  descricaoFaixa: z.string().max(100),
  numeroDeGanhadores: z.number().int().min(0),
  valorPremio: Dinheiro,
});

export const CaixaMegaSenaPayloadSchema = z.looseObject({
  tipoJogo: z.literal('MEGA_SENA'),
  numero: z.number().int().min(1).max(999_999),
  dataApuracao: DataBR,
  listaDezenas: z.array(Dezena).length(6),
  dezenasSorteadasOrdemSorteio: z.array(Dezena).length(6).nullish(),
  listaRateioPremio: z.array(CaixaRateioSchema).max(10),
  acumulado: z.boolean(),
  dataProximoConcurso: z.union([DataBR, z.literal('')]).nullish(),
  numeroConcursoProximo: z.number().int().min(1).nullish(),
  valorEstimadoProximoConcurso: Dinheiro.nullish(),
  /** P3: semântica observada em 2026-11-12: 1 = concurso normal (3084),
   * 2 = especial (2955 = Mega da Virada 2025). Fixtures reais anexas. */
  indicadorConcursoEspecial: z.number().int().nullish(),
  localSorteio: z.string().max(200).nullish(),
  nomeMunicipioUFSorteio: z.string().max(200).nullish(),
  listaMunicipioUFGanhadores: z
    .array(
      z.looseObject({
        municipio: z.string().max(100),
        uf: z.string().max(40),
        ganhadores: z.number().int().min(0),
      }),
    )
    .max(1000)
    .nullish(),
});

export type CaixaMegaSenaPayload = z.infer<typeof CaixaMegaSenaPayloadSchema>;

/**
 * Espelho `loteriascaixa-api` (formato próprio, docs/01 §3.1; fixture real
 * `3084.loteriascaixa.json`). Campos ignorados são descartados pelo adapter.
 */
export const CommunityMegaSenaPayloadSchema = z.looseObject({
  loteria: z.literal('megasena'),
  concurso: z.number().int().min(1).max(999_999),
  data: DataBR,
  concursoEspecial: z.boolean(),
  dezenas: z.array(Dezena).length(6),
  dezenasOrdemSorteio: z.array(Dezena).length(6).nullish(),
  premiacoes: z
    .array(
      z.looseObject({
        descricao: z.string().max(100),
        faixa: z.number().int().min(1).max(10),
        ganhadores: z.number().int().min(0),
        valorPremio: Dinheiro,
      }),
    )
    .max(10),
  acumulou: z.boolean(),
  proximoConcurso: z.number().int().min(1).nullish(),
  dataProximoConcurso: z.string().max(10).nullish(),
  valorEstimadoProximoConcurso: Dinheiro.nullish(),
  local: z.string().max(200).nullish(),
  estadosPremiados: z.array(z.unknown()).max(1000).nullish(),
});

export type CommunityMegaSenaPayload = z.infer<typeof CommunityMegaSenaPayloadSchema>;

/** Faixa de rateio normalizada do snapshot (Mega-Sena: tiers 1–3). */
export const DrawPrizeSchema = z.looseObject({
  tier: z.number().int().min(1).max(3),
  description: z.string().min(1).max(100),
  winners: z.number().int().min(0),
  prizeCents: z.number().int().min(0),
});

/** `Draw` normalizado (docs/09 §1.2) — valida o snapshot na leitura (D23). */
export const DrawSchema = z.looseObject({
  lottery: z.literal('megasena'),
  contest: z.number().int().min(1).max(999_999),
  drawDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  special: z.boolean(),
  numbers: z.array(z.number().int().min(1).max(60)).length(6),
  drawOrder: z.array(z.number().int().min(1).max(60)).length(6).nullish(),
  extra: z.null(),
  prizes: z.array(DrawPrizeSchema).max(3),
  accumulated: z.boolean(),
  nextContest: z.number().int().min(1).nullish(),
  nextDrawDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  nextEstimateCents: z.number().int().min(0).nullish(),
  location: z
    .looseObject({
      place: z.string().max(200).nullish(),
      city: z.string().max(200).nullish(),
    })
    .nullish(),
  winnerLocations: z
    .array(
      z.looseObject({
        city: z.string().min(1).max(100),
        uf: z.string().min(2).max(40),
        winners: z.number().int().min(0),
      }),
    )
    .nullish(),
  status: z.enum(['parcial', 'completo']),
  source: z.looseObject({
    kind: z.enum(['caixa-oficial', 'fallback-comunitario', 'xlsx-oficial']),
    url: z.string().min(1),
    fetchedAt: z.string().min(1),
    verifiedOfficial: z.boolean(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullish(),
  }),
});

export type DrawNormalized = z.infer<typeof DrawSchema>;

/**
 * Converte o tipo inferido do Zod (com `null` de `.nullish()`) para o tipo de
 * domínio `DrawResult` (opcional = `undefined`).
 */
export function toDomainDraw(parsed: DrawNormalized): import('../core/types').DrawResult {
  return {
    ...parsed,
    drawOrder: parsed.drawOrder ?? undefined,
    nextContest: parsed.nextContest ?? undefined,
    nextDrawDate: parsed.nextDrawDate ?? undefined,
    nextEstimateCents: parsed.nextEstimateCents ?? undefined,
    location: parsed.location
      ? { place: parsed.location.place ?? undefined, city: parsed.location.city ?? undefined }
      : undefined,
    winnerLocations: parsed.winnerLocations?.map((w) => ({
      city: w.city,
      uf: w.uf,
      winners: w.winners,
    })),
    prizes: parsed.prizes.map((p) => ({
      tier: p.tier,
      description: p.description,
      winners: p.winners,
      prizeCents: p.prizeCents,
    })),
    source: { ...parsed.source, sha256: parsed.source.sha256 ?? undefined },
  };
}

/** Snapshot `draws.json` (docs/09 §1.3): ordem crescente de contest, sem lacunas. */
export const DrawSnapshotSchema = z.looseObject({
  schemaVersion: z.literal(1),
  lottery: z.literal('megasena'),
  draws: z.array(DrawSchema).max(1_000_000),
});

export type DrawSnapshot = z.infer<typeof DrawSnapshotSchema>;
