/**
 * Adapter e consistência da Quina (docs/12 §4, D32): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro (P2/P8).
 *
 * Regras confirmadas por fixtures reais (`tests/fixtures/quina/`):
 * - Concurso 1 (`1.caixa.json`): `13/03/1994` (P23: piso 1994), com apenas 3
 *   faixas (5, 4 e 3 acertos — Duque/2 acertos não existia em 1994).
 * - Mapeamento de faixa (`resolveHitTier`): feito pela quantidade de acertos
 *   de `descricaoFaixa` ("5 acertos" → tier 1 … "2 acertos" → tier 4), nunca
 *   pelo número `faixa` cru. Rótulo desconhecido rejeita (`ConsistencyError`).
 * - P18 (`7051.caixa.json`, Quina de São João 2026): `indicadorConcursoEspecial = 2`
 *   → `special: true` (e `accumulated: false`).
 * - P22 (`7164.caixa.json`, acumulado): `winners = 0` na faixa 1 ⇒ `accumulated = true`.
 */

import type { DrawResult, DrawSource, PrizeTier } from '../core/types';
import {
  ConsistencyError,
  assertDrawBaseConsistency,
  brDateToIso,
  isPartialPrizes,
  mapCaixaWinnerLocations,
  parseCommunityLocation,
  reaisToCents,
  resolveHitTier,
  sanitizeText,
  zodBrief,
} from '../core/adapt-common';
import { quinaRules } from './rules';
import { CaixaQuinaPayloadSchema, CommunityQuinaPayloadSchema, QuinaDrawSchema } from './schema';
import type { CaixaQuinaPayload, CommunityQuinaPayload } from './schema';

const DATA_CONCURSO_1 = '1994-03-13'; // confirmado pela fixture F6 quina/1.caixa.json
const MIN_YEAR_QUINA = 1994;

/** Consistência do `Draw` isolado da Quina (D32/P22). */
export function assertQuinaConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: QuinaDrawSchema,
    drawSize: quinaRules.drawSize,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });

  if (draw.status === 'completo') {
    // Concursos antigos (ex.: 1994, quina/1) têm 3 faixas (5, 4 e 3 acertos,
    // sem Duque). A faixa 4 (Duque) é opcional no rateio histórico.
    for (const tier of [1, 2, 3] as const) {
      const prize = draw.prizes.find((p) => p.tier === tier);
      if (!prize) {
        throw new ConsistencyError(`rateio completo sem a faixa ${tier} em ${draw.contest}`);
      }
    }
    for (const prize of draw.prizes) {
      if (prize.tier >= 2 && (prize.winners <= 0 || prize.prizeCents <= 0)) {
        throw new ConsistencyError(
          `faixa ${prize.tier} completa com ganhadores/prêmio zerados em ${draw.contest}`,
        );
      }
    }
    const quina = draw.prizes.find((p) => p.tier === 1);
    if (quina && quina.winners === 0 && draw.accumulated === false && draw.special === false) {
      throw new ConsistencyError(
        `faixa 1 sem ganhadores mas acumulado=false em ${draw.contest} (exceção: concurso especial)`,
      );
    }
  }
}

interface AdaptOptions {
  /** Referência de "agora" (ISO com fuso) para a regra de data futura. */
  nowIso?: string;
}

/**
 * Payload BRUTO da CAIXA (ou do espelho guidi, formato idêntico) → `Draw`.
 * Rejeita (`ConsistencyError`) qualquer violação; nunca inventa campo.
 */
export function adaptCaixaQuina(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaQuinaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaQuinaPayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const drawOrder = payload.dezenasSorteadasOrdemSorteio?.map((d) => Number(d));
  const special = payload.indicadorConcursoEspecial === 2;

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: resolveHitTier(r.descricaoFaixa, quinaRules),
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);

  const quina = prizes.find((p) => p.tier === 1);
  if (quina && quina.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulado : true;
    if (payload.acumulado !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulado do payload (${payload.acumulado}) diverge da regra da faixa 1 em ${payload.numero}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'quina',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_QUINA),
    special,
    numbers,
    drawOrder,
    extra: null,
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulado,
    nextContest: payload.numeroConcursoProximo ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_QUINA),
    nextEstimateCents:
      payload.valorEstimadoProximoConcurso === undefined ||
      payload.valorEstimadoProximoConcurso === null
        ? undefined
        : reaisToCents(payload.valorEstimadoProximoConcurso),
    location: {
      place: sanitizeText(payload.localSorteio, 200),
      city: sanitizeText(payload.nomeMunicipioUFSorteio, 200),
    },
    winnerLocations: mapCaixaWinnerLocations(payload.listaMunicipioUFGanhadores),
    status: parcial ? 'parcial' : 'completo',
    source,
  };

  assertQuinaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (mesma saída normalizada
 * do adapter oficial).
 */
export function adaptCommunityQuina(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityQuinaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityQuinaPayload = parsed.data;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: resolveHitTier(r.descricao, quinaRules),
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  const special = payload.concursoEspecial;

  const quina = prizes.find((p) => p.tier === 1);
  if (quina && quina.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulou : true;
    if (payload.acumulou !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulou do espelho (${payload.acumulou}) diverge da regra da faixa 1 em ${payload.concurso}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'quina',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_QUINA),
    special,
    numbers: payload.dezenas.map((d) => Number(d)).sort((a, b) => a - b),
    drawOrder: payload.dezenasOrdemSorteio?.map((d) => Number(d)),
    extra: null,
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulou,
    nextContest: payload.proximoConcurso ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_QUINA),
    nextEstimateCents:
      payload.valorEstimadoProximoConcurso === undefined ||
      payload.valorEstimadoProximoConcurso === null
        ? undefined
        : reaisToCents(payload.valorEstimadoProximoConcurso),
    location: parseCommunityLocation(payload.local),
    winnerLocations: undefined,
    status: parcial ? 'parcial' : 'completo',
    source,
  };

  assertQuinaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
