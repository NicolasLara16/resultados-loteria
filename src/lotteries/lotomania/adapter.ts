/**
 * Adapter e consistência da Lotomania (docs/12 §4, D32): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro (P2/P8).
 *
 * Regras confirmadas por fixtures reais (`tests/fixtures/lotomania/`):
 * - Concurso 1 (`1.caixa.json`): `02/10/1999` (P23: piso 1999), com 6 faixas —
 *   20, 19, 18, 17, 16 acertos e o zerado ("0 acertos") na **faixa 6**.
 * - Concurso 2997 (`2997.caixa.json`): 7 faixas — 20, 19, 18, 17, 16, 15
 *   acertos e o zerado na **faixa 7**.
 * - Mapeamento de faixa (`resolveHitTier`): feito pela quantidade de ACERTOS
 *   de `descricaoFaixa` ("20 acertos" → tier 1 … "0 acertos" → tier 7),
 *   NUNCA pelo número `faixa` cru — a numeração do zerado varia por época
 *   (P14/P16). Rótulo desconhecido rejeita (`ConsistencyError`).
 * - "00" → 0 no domínio (D13); universo 0..99.
 * - P22 (2997, acumulado): `winners = 0` na faixa 1 (20 acertos) ⇒
 *   `accumulated = true`. A faixa do zerado (tier 7) PODE ter 0 ganhadores e
 *   prêmio 0 em concurso completo (2997) — exceção de consistência.
 * - A faixa de 15 acertos (tier 6) não existe nos concursos antigos (1 de
 *   1999 tem 6 faixas): opcional no rateio histórico, obrigatória nas demais
 *   regras de prêmio.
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
import { lotomaniaRules } from './rules';
import {
  CaixaLotomaniaPayloadSchema,
  CommunityLotomaniaPayloadSchema,
  LotomaniaDrawSchema,
} from './schema';
import type { CaixaLotomaniaPayload, CommunityLotomaniaPayload } from './schema';

const DATA_CONCURSO_1 = '1999-10-02'; // confirmado pela fixture F6 lotomania/1.caixa.json
const MIN_YEAR_LOTOMANIA = 1999;

/** Faixas obrigatórias em concurso completo (P14: fixture 1 tem 6 faixas — sem 15 acertos). */
const FAIXAS_OBRIGATORIAS = [1, 2, 3, 4, 5, 7] as const;
/** Faixa obrigatória do zerado ("0 acertos", tier 7): pode ter 0 ganhadores em completo (2997). */
const TIER_ZERADO = 7;

/** Consistência do `Draw` isolado da Lotomania (D32/P22). */
export function assertLotomaniaConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: LotomaniaDrawSchema,
    drawSize: lotomaniaRules.drawSize,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });

  if (draw.status === 'completo') {
    // Faixas obrigatórias: 20–16 acertos + zerado (tier 7). A de 15 acertos
    // (tier 6) é opcional no histórico (concurso 1, 1999, tem 6 faixas).
    for (const tier of FAIXAS_OBRIGATORIAS) {
      const prize = draw.prizes.find((p) => p.tier === tier);
      if (!prize) {
        throw new ConsistencyError(`rateio completo sem a faixa ${tier} em ${draw.contest}`);
      }
    }
    for (const prize of draw.prizes) {
      if (prize.tier === TIER_ZERADO) {
        continue; // o "0 acertos" pode não ter ganhadores em concurso completo (2997)
      }
      if (prize.winners > 0 && prize.prizeCents <= 0) {
        throw new ConsistencyError(
          `faixa ${prize.tier} completa com ganhadores mas prêmio zerado em ${draw.contest}`,
        );
      }
      if (prize.winners === 0 && prize.prizeCents === 0) {
        // EVIDÊNCIA (fixture OFICIAL 2990, 21/10/2026 — capturada em
        // 2026-11-18): um PREFIXO CONTÍGUO de faixas zeradas a partir do topo
        // é legítimo — o payload oficial trouxe a faixa 2 (19 acertos) com
        // 0 ganhadores/0 prêmio, faixa 1 acumulada (0/0) e as faixas 3–6
        // pagando. Só é incoerente quando alguma faixa ACIMA (tier menor)
        // teve ganhadores — o valor da faixa vazia deveria ter descido.
        const acimaComGanhadores = draw.prizes.some(
          (p) => p.tier < prize.tier && p.tier !== TIER_ZERADO && p.winners > 0,
        );
        if (acimaComGanhadores) {
          throw new ConsistencyError(
            `faixa ${prize.tier} zerada abaixo de faixa com ganhadores em ${draw.contest}`,
          );
        }
        continue;
      }
      if (prize.winners === 0 && prize.prizeCents > 0) {
        throw new ConsistencyError(
          `faixa ${prize.tier} completa com prêmio declarado mas sem ganhadores em ${draw.contest}`,
        );
      }
    }
    const vinte = draw.prizes.find((p) => p.tier === 1);
    if (vinte && vinte.winners === 0 && draw.accumulated === false && draw.special === false) {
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
export function adaptCaixaLotomania(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaLotomaniaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaLotomaniaPayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const drawOrder = payload.dezenasSorteadasOrdemSorteio?.map((d) => Number(d));
  const special = payload.indicadorConcursoEspecial === 2;

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: resolveHitTier(r.descricaoFaixa, lotomaniaRules),
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);

  const vinte = prizes.find((p) => p.tier === 1);
  if (vinte && vinte.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulado : true;
    if (payload.acumulado !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulado do payload (${payload.acumulado}) diverge da regra da faixa 1 em ${payload.numero}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'lotomania',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_LOTOMANIA),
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
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_LOTOMANIA),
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

  assertLotomaniaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (mesma saída normalizada
 * do adapter oficial).
 */
export function adaptCommunityLotomania(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityLotomaniaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityLotomaniaPayload = parsed.data;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: resolveHitTier(r.descricao, lotomaniaRules),
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  const special = payload.concursoEspecial;

  const vinte = prizes.find((p) => p.tier === 1);
  if (vinte && vinte.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulou : true;
    if (payload.acumulou !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulou do espelho (${payload.acumulou}) diverge da regra da faixa 1 em ${payload.concurso}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'lotomania',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_LOTOMANIA),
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
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_LOTOMANIA),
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

  assertLotomaniaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
