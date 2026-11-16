/**
 * Adapter e consistência da Lotofácil (docs/12 §4, D32): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro (P2/P8).
 *
 * Regras confirmadas por fixtures reais (`tests/fixtures/lotofacil/`):
 * - Concurso 1 (`1.caixa.json`): `29/09/2003` (P23: piso 2003), com as 5 faixas
 *   (15 a 11 acertos) já presentes.
 * - Mapeamento de faixa (`resolveHitTier`): feito pela quantidade de acertos
 *   de `descricaoFaixa` ("15 acertos" → tier 1 … "11 acertos" → tier 5), nunca
 *   pelo número `faixa` cru. Rótulo desconhecido rejeita (`ConsistencyError`).
 * - P18 (`3780.caixa.json`, Lotofácil da Independência 2026):
 *   `indicadorConcursoEspecial = 2` → `special: true`.
 * - P22 (`3769.caixa.json`, acumulado): `winners = 0` na faixa 1 ⇒
 *   `accumulated = true`.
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
import { lotofacilRules } from './rules';
import {
  CaixaLotofacilPayloadSchema,
  CommunityLotofacilPayloadSchema,
  LotofacilDrawSchema,
} from './schema';
import type { CaixaLotofacilPayload, CommunityLotofacilPayload } from './schema';

const DATA_CONCURSO_1 = '2003-09-29'; // confirmado pela fixture F6 lotofacil/1.caixa.json
const MIN_YEAR_LOTOFACIL = 2003;

/** Consistência do `Draw` isolado da Lotofácil (D32/P22). */
export function assertLotofacilConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: LotofacilDrawSchema,
    drawSize: lotofacilRules.drawSize,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });

  if (draw.status === 'completo') {
    // Todas as 5 faixas (15–11 acertos) existem até no concurso 1 (2003).
    for (const tier of [1, 2, 3, 4, 5] as const) {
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
    const quinze = draw.prizes.find((p) => p.tier === 1);
    if (quinze && quinze.winners === 0 && draw.accumulated === false && draw.special === false) {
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
export function adaptCaixaLotofacil(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaLotofacilPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaLotofacilPayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const drawOrder = payload.dezenasSorteadasOrdemSorteio?.map((d) => Number(d));
  const special = payload.indicadorConcursoEspecial === 2;

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: resolveHitTier(r.descricaoFaixa, lotofacilRules),
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);

  const quinze = prizes.find((p) => p.tier === 1);
  if (quinze && quinze.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulado : true;
    if (payload.acumulado !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulado do payload (${payload.acumulado}) diverge da regra da faixa 1 em ${payload.numero}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'lotofacil',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_LOTOFACIL),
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
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_LOTOFACIL),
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

  assertLotofacilConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (mesma saída normalizada
 * do adapter oficial).
 */
export function adaptCommunityLotofacil(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityLotofacilPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityLotofacilPayload = parsed.data;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: resolveHitTier(r.descricao, lotofacilRules),
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  const special = payload.concursoEspecial;

  const quinze = prizes.find((p) => p.tier === 1);
  if (quinze && quinze.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulou : true;
    if (payload.acumulou !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulou do espelho (${payload.acumulou}) diverge da regra da faixa 1 em ${payload.concurso}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'lotofacil',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_LOTOFACIL),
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
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_LOTOFACIL),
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

  assertLotofacilConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
