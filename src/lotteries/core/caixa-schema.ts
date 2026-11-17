/**
 * Fábricas Zod para payloads da CAIXA, espelhos comunitários e snapshots
 * (docs/12 §4.1, D32).
 *
 * Uso EXCLUSIVO no servidor e na CLI de ingestão (`eslint.config.mjs` bane
 * este módulo em `"use client"` via `CLIENT_LOTTERY_SERVER_RULE`).
 * Sem `@/`, sem `server-only` e sem React/Next (D26).
 */

import { z } from 'zod';

import type { DrawResult, LotteryId } from './types';

/** "06".."60" ou "00".."99" — o adapter converte para inteiro (D13). */
export const DezenaSchema = z.string().regex(/^\d{2}$/);
/** dd/MM/aaaa. */
export const DataBRSchema = z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/);
/** R$ em reais (float) — vira centavos inteiros no adapter (D27). */
export const DinheiroSchema = z.number().min(0).max(1e12);

export const CaixaRateioSchema = z.looseObject({
  faixa: z.number().int().min(1).max(10),
  descricaoFaixa: z.string().max(100),
  numeroDeGanhadores: z.number().int().min(0),
  valorPremio: DinheiroSchema,
});

export interface CaixaPayloadFactoryOptions<TTipo extends string> {
  tipoJogo: TTipo;
  drawSize: number;
  secondDraw?: boolean;
  trevos?: boolean;
  /**
   * Tamanho de `dezenasSorteadasOrdemSorteio` (padrão = `drawSize`). A Dupla
   * Sena traz 12 entradas — a ordem física dos DOIS sorteios concatenados.
   */
  ordemSize?: number;
}

/**
 * Fábrica do schema de payload bruto da CAIXA (servicebus2/servicebus3 e
 * espelho guidi, formato bruto idêntico). Campos usados são estritos;
 * desconhecidos são ignorados (`looseObject`, P8).
 */
export function makeCaixaPayloadSchema<TTipo extends string>(
  opts: CaixaPayloadFactoryOptions<TTipo>,
) {
  return z.looseObject({
    tipoJogo: z.literal(opts.tipoJogo),
    numero: z.number().int().min(1).max(999_999),
    dataApuracao: DataBRSchema,
    listaDezenas: z.array(DezenaSchema).length(opts.drawSize),
    dezenasSorteadasOrdemSorteio: z
      .array(DezenaSchema)
      .length(opts.ordemSize ?? opts.drawSize)
      .nullish(),
    listaDezenasSegundoSorteio: opts.secondDraw
      ? z.array(DezenaSchema).length(opts.drawSize)
      : z.array(DezenaSchema).nullish(),
    trevosSorteados: opts.trevos
      ? z.array(z.union([z.string(), z.number()])).length(2)
      : z.unknown().nullish(),
    listaRateioPremio: z.array(CaixaRateioSchema).max(10),
    acumulado: z.boolean(),
    dataProximoConcurso: z.union([DataBRSchema, z.literal('')]).nullish(),
    numeroConcursoProximo: z.number().int().min(1).nullish(),
    valorEstimadoProximoConcurso: DinheiroSchema.nullish(),
    indicadorConcursoEspecial: z.number().int().nullish(),
    localSorteio: z.string().max(200).nullish(),
    nomeMunicipioUFSorteio: z.string().max(200).nullish(),
    nomeTimeCoracaoMesSorte: z.string().max(200).nullish(),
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
}

export interface CommunityPayloadFactoryOptions<TId extends LotteryId> {
  loteria: TId;
  drawSize: number;
  secondDraw?: boolean;
  trevos?: boolean;
}

/**
 * Fábrica do schema do espelho comunitário `loteriascaixa-api` (formato
 * próprio, docs/01 §3.1).
 */
export function makeCommunityPayloadSchema<TId extends LotteryId>(
  opts: CommunityPayloadFactoryOptions<TId>,
) {
  return z.looseObject({
    loteria: z.literal(opts.loteria),
    concurso: z.number().int().min(1).max(999_999),
    data: DataBRSchema,
    concursoEspecial: z.boolean(),
    dezenas: z.array(DezenaSchema).length(opts.drawSize),
    dezenasOrdemSorteio: z.array(DezenaSchema).length(opts.drawSize).nullish(),
    trevos: opts.trevos
      ? z.array(z.union([z.string(), z.number()])).length(2)
      : z.unknown().nullish(),
    premiacoes: z
      .array(
        z.looseObject({
          descricao: z.string().max(100),
          faixa: z.number().int().min(1).max(10),
          ganhadores: z.number().int().min(0),
          valorPremio: DinheiroSchema,
        }),
      )
      .max(10),
    acumulou: z.boolean(),
    proximoConcurso: z.number().int().min(1).nullish(),
    dataProximoConcurso: z.string().max(10).nullish(),
    valorEstimadoProximoConcurso: DinheiroSchema.nullish(),
    local: z.string().max(200).nullish(),
    timeCoracao: z.string().max(200).nullish(),
    mesSorte: z.string().max(100).nullish(),
    estadosPremiados: z.array(z.unknown()).max(1000).nullish(),
  });
}

export interface DrawSchemaFactoryOptions<TId extends LotteryId> {
  lottery: TId;
  universe: { min: number; max: number };
  drawSize: number;
  maxTiers: number;
  secondDraw?: boolean;
  trevos?: boolean;
  extraKind?: 'team' | 'month';
  /**
   * Mínimo aceito para `extra.id` (padrão 1). A Timemania usa 0 como
   * SENTINELA "time sem mapeamento" (P15/F7 pendente): até existir a lista
   * oficial dos 80 times, o adapter grava o rótulo normalizado do payload e
   * `id: 0`, e a conferência por time fica bloqueada (fail-closed, D15).
   */
  extraIdMin?: number;
}

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Fábrica do schema de `Draw` normalizado (docs/09 §1.2) — valida o snapshot
 * na leitura (D23).
 */
export function makeDrawSchema<TId extends LotteryId>(opts: DrawSchemaFactoryOptions<TId>) {
  const NumberInUniverse = z.number().int().min(opts.universe.min).max(opts.universe.max);
  const DrawPrizeSchema = z.looseObject({
    tier: z.number().int().min(1).max(opts.maxTiers),
    description: z.string().min(1).max(100),
    winners: z.number().int().min(0),
    prizeCents: z.number().int().min(0),
  });

  const extraSchema = opts.extraKind
    ? z
        .looseObject({
          kind: z.literal(opts.extraKind),
          id: z
            .number()
            .int()
            .min(opts.extraIdMin ?? 1),
          label: z.string().min(1).max(200),
        })
        .nullable()
    : z.null();

  return z.looseObject({
    lottery: z.literal(opts.lottery),
    contest: z.number().int().min(1).max(999_999),
    drawDate: IsoDateSchema,
    special: z.boolean(),
    numbers: z.array(NumberInUniverse).length(opts.drawSize),
    drawOrder: z.array(NumberInUniverse).length(opts.drawSize).nullish(),
    secondNumbers: opts.secondDraw
      ? z.array(NumberInUniverse).length(opts.drawSize).nullish()
      : z.undefined().nullish(),
    trevos: opts.trevos
      ? z.array(z.number().int().min(1).max(6)).length(2).nullish()
      : z.undefined().nullish(),
    extra: extraSchema,
    prizes: z.array(DrawPrizeSchema).max(opts.maxTiers),
    accumulated: z.boolean(),
    nextContest: z.number().int().min(1).nullish(),
    nextDrawDate: IsoDateSchema.nullish(),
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
}

/** Fábrica do schema de snapshot `draws.json` (docs/09 §1.3). */
export function makeSnapshotSchema<TId extends LotteryId, TDraw extends z.ZodType>(
  lottery: TId,
  drawSchema: TDraw,
) {
  return z.looseObject({
    schemaVersion: z.literal(1),
    lottery: z.literal(lottery),
    draws: z.array(drawSchema).max(1_000_000),
  });
}

/** Shape mínimo produzido pelo `makeDrawSchema` para conversão ao domínio `DrawResult`. */
export interface ParsedDrawShape {
  lottery: LotteryId;
  contest: number;
  drawDate: string;
  special: boolean;
  numbers: number[];
  drawOrder?: number[] | null;
  secondNumbers?: number[] | null;
  trevos?: number[] | null;
  extra: { kind: 'team' | 'month'; id: number; label: string } | null;
  prizes: { tier: number; description: string; winners: number; prizeCents: number }[];
  accumulated: boolean;
  nextContest?: number | null;
  nextDrawDate?: string | null;
  nextEstimateCents?: number | null;
  location?: { place?: string | null; city?: string | null } | null;
  winnerLocations?: { city: string; uf: string; winners: number }[] | null;
  status: 'parcial' | 'completo';
  source: {
    kind: 'caixa-oficial' | 'fallback-comunitario' | 'xlsx-oficial';
    url: string;
    fetchedAt: string;
    verifiedOfficial: boolean;
    sha256?: string | null;
  };
}

/**
 * Converte o tipo inferido do Zod (com `null` de `.nullish()`) para o tipo de
 * domínio `DrawResult` (opcional = `undefined`).
 */
export function toDomainDraw(parsed: ParsedDrawShape): DrawResult {
  return {
    lottery: parsed.lottery,
    contest: parsed.contest,
    drawDate: parsed.drawDate,
    special: parsed.special,
    numbers: parsed.numbers,
    drawOrder: parsed.drawOrder ?? undefined,
    secondNumbers: parsed.secondNumbers ?? undefined,
    trevos: parsed.trevos ?? undefined,
    extra: parsed.extra,
    prizes: parsed.prizes.map((p) => ({
      tier: p.tier,
      description: p.description,
      winners: p.winners,
      prizeCents: p.prizeCents,
    })),
    accumulated: parsed.accumulated,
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
    status: parsed.status,
    source: { ...parsed.source, sha256: parsed.source.sha256 ?? undefined },
  };
}
