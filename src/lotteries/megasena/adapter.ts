/**
 * Adapter e consistência da Mega-Sena (docs/09 §1.2): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro — nada é gravado (P2/P8). Domínio puro; sem I/O e sem
 * `Date.now()`.
 */

import type { DrawResult, DrawSource, PrizeTier } from '../core/types';
import {
  ConsistencyError,
  assertContestDateOrder,
  assertDrawBaseConsistency,
  brDateToIso,
  isPartialPrizes,
  mapCaixaWinnerLocations,
  parseCommunityLocation,
  reaisToCents,
  sanitizeText,
  zodBrief,
} from '../core/adapt-common';
import { CaixaMegaSenaPayloadSchema, CommunityMegaSenaPayloadSchema, DrawSchema } from './schema';
import type { CaixaMegaSenaPayload, CommunityMegaSenaPayload } from './schema';

export { ConsistencyError, assertContestDateOrder, brDateToIso, reaisToCents, sanitizeText };

const DATA_CONCURSO_1 = '1996-03-11'; // data oficial do concurso 1 (a confirmar no backfill)
/** P23: piso de data da Mega-Sena (passado explicitamente ao brDateToIso). */
const MIN_YEAR_MEGA = 1996;

/** Consistência do `Draw` isolado da Mega-Sena (docs/09 §1.2, regras 1–6). */
export function assertDrawConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: DrawSchema,
    drawSize: 6,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });

  if (draw.status === 'completo') {
    for (const tier of [1, 2, 3] as const) {
      const prize = draw.prizes.find((p) => p.tier === tier);
      if (!prize) {
        throw new ConsistencyError(`rateio completo sem a faixa ${tier} em ${draw.contest}`);
      }
      if (tier >= 2 && (prize.winners <= 0 || prize.prizeCents <= 0)) {
        throw new ConsistencyError(
          `faixa ${tier} completa com ganhadores/prêmio zerados em ${draw.contest}`,
        );
      }
    }
    const sena = draw.prizes.find((p) => p.tier === 1);
    if (sena && sena.winners === 0 && draw.accumulated === false && draw.special === false) {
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
 * Rejeita (ConsistencyError) qualquer violação; nunca inventa campo.
 */
export function adaptCaixaMegaSena(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaMegaSenaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaMegaSenaPayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const drawOrder = payload.dezenasSorteadasOrdemSorteio?.map((d) => Number(d));

  // P3: indicadorConcursoEspecial — evidência das fixtures reais: 1 = normal
  // (3084), 2 = especial (2955 = Mega da Virada 2025).
  const special = payload.indicadorConcursoEspecial === 2;

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: r.faixa,
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);

  const sena = prizes.find((p) => p.tier === 1);
  if (sena && sena.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulado : true;
    if (payload.acumulado !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulado do payload (${payload.acumulado}) diverge da regra da faixa 1 em ${payload.numero}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'megasena',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_MEGA),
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
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_MEGA),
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

  assertDrawConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (MESMA saída do adapter
 * oficial — P12: o adapter normaliza e o `reconcile` compara campo a campo).
 */
export function adaptCommunityMegaSena(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityMegaSenaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityMegaSenaPayload = parsed.data;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: r.faixa,
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));
  const parcial = isPartialPrizes(prizes);

  const special = payload.concursoEspecial;
  const sena = prizes.find((p) => p.tier === 1);
  if (sena && sena.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulou : true;
    if (payload.acumulou !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulou do espelho (${payload.acumulou}) diverge da regra da faixa 1 em ${payload.concurso}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'megasena',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_MEGA),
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
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_MEGA),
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

  assertDrawConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
