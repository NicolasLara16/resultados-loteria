/**
 * Adapter e consistência da Dupla Sena (docs/12 §4, D32): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro (P2/P8).
 *
 * Regras confirmadas por fixtures reais (`tests/fixtures/duplasena/`):
 * - Concurso 1 (`1.caixa.json`): `06/11/2001` (piso OBRIGATÓRIO do módulo),
 *   formato ANTIGO com apenas 4 faixas — 1 ("6 acertos", 1º), 5 ("6 acertos",
 *   2º), 6 ("5 acertos", 2º) e 7 ("4 acertos", 2º); não havia terno em 2001.
 * - P16 FECHADO (fixtures 3030 e 2940): 8 faixas — **1–4 = 1º sorteio**
 *   (6/5/4/3 acertos) e **5–8 = 2º sorteio** (mesma ordem). O SORTEIO da
 *   faixa vem do intervalo do número `faixa` (≤ 4 → 1º, 5–8 → 2º), e os
 *   ACERTOS vêm SEMPRE de `descricaoFaixa` (D46) — nunca o contrário. Faixa
 *   > 8 ou acertos fora de 3–6 rejeitam.
 * - Concurso especial 2940 (Dupla de Páscoa, 04/04/2026):
 *   `indicadorConcursoEspecial = 2` → `special: true`; o `listaRateioPremio`
 *   tem as MESMAS 8 faixas, SEM faixa extra — a existência de um prêmio
 * bônus FORA do rateio segue P17 pendente (nada inventado, D20).
 * - P22: sena de um sorteio com 0 ganhadores ⇒ `accumulated = true` (3030,
 *   3033 e 1 têm as duas senas zeradas e `acumulado = true`; 2940, especial,
 *   tem ganhadores e `acumulado = false`). Heurística com evidência de
 *   fixture; ingestão falha fechada se divergir.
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
  sanitizeText,
  zodBrief,
} from '../core/adapt-common';
import { duplaSenaRules } from './rules';
import {
  CaixaDuplaSenaPayloadSchema,
  CommunityDuplaSenaPayloadSchema,
  DuplaSenaDrawSchema,
} from './schema';
import type { CaixaDuplaSenaPayload, CommunityDuplaSenaPayload } from './schema';

const DATA_CONCURSO_1 = '2001-11-06'; // confirmado pela fixture F6 duplasena/1.caixa.json
const MIN_YEAR_DUPLA_SENA = 2001;

/**
 * (`faixa`, `descricaoFaixa`) → `tier` das regras (P16/D46): acertos SEMPRE
 * de `descricaoFaixa` ("N acertos", N em 3–6); sorteio pelo intervalo do
 * `faixa` cru (1–4 → 1º sorteio, 5–8 → 2º). Qualquer outra combinação
 * (faixa fora de 1–8, acertos fora de 3–6) REJEITA (fail-closed).
 */
export function resolveDuplaSenaTier(faixa: number, descricaoFaixa: string): number {
  const cleaned = sanitizeText(descricaoFaixa, 100);
  const match = cleaned ? /^(\d+)\s+acertos?$/i.exec(cleaned) : null;
  if (!match) {
    throw new ConsistencyError(`faixa desconhecida: "${String(descricaoFaixa)}"`);
  }
  const hits = Number(match[1]);
  const draw: 1 | 2 = faixa <= 4 ? 1 : 2;
  if (!Number.isInteger(faixa) || faixa < 1 || faixa > 8) {
    throw new ConsistencyError(`número de faixa fora de 1–8: ${String(faixa)}`);
  }
  const rule = duplaSenaRules.prizeTiers.find(
    (t) => t.kind === 'hits' && t.hits === hits && t.draw === draw,
  );
  if (!rule) {
    throw new ConsistencyError(
      `faixa não prevista em duplasena (sorteio ${draw}, "${String(descricaoFaixa)}")`,
    );
  }
  return rule.tier;
}

/** Dezenas do 2º sorteio: 6 inteiros distintos em ordem crescente (fail-closed). */
function assertSecondNumbers(draw: DrawResult): void {
  const second = draw.secondNumbers;
  if (second === undefined) {
    throw new ConsistencyError(`2º sorteio ausente em ${draw.contest} (falha fechada)`);
  }
  if (second.length !== duplaSenaRules.drawSize) {
    throw new ConsistencyError(`2º sorteio de ${draw.contest} não tem 6 dezenas`);
  }
  if (new Set(second).size !== second.length) {
    throw new ConsistencyError(`dezenas repetidas no 2º sorteio de ${draw.contest}`);
  }
  if (second.some((n, i) => i > 0 && n <= (second[i - 1] as number))) {
    throw new ConsistencyError(`dezenas do 2º sorteio fora de ordem crescente em ${draw.contest}`);
  }
}

/** Heurística P22 (evidência de fixture): sena de um sorteio zerada ⇒ acumulado. */
function assertSenasEAacumulado(
  prizes: readonly PrizeTier[],
  contest: number,
  special: boolean,
  accumulated: boolean,
): void {
  if (prizes.length === 0) {
    return; // parcial (P2)
  }
  for (const tier of [1, 5] as const) {
    const sena = prizes.find((p) => p.tier === tier);
    if (sena && sena.winners === 0 && accumulated === false && special === false) {
      throw new ConsistencyError(
        `sena do sorteio ${tier <= 4 ? '1º' : '2º'} sem ganhadores mas acumulado=false em ${contest} (exceção: concurso especial)`,
      );
    }
  }
}

/** Consistência do `Draw` isolado da Dupla Sena (D32/P22). */
export function assertDuplaSenaConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: DuplaSenaDrawSchema,
    drawSize: duplaSenaRules.drawSize,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });
  assertSecondNumbers(draw);

  if (draw.status === 'completo') {
    // P16: as senas dos DOIS sorteios (tiers 1 e 5) são obrigatórias; as
    // faixas inferiores podem faltar no histórico (concurso 1 de 2001 não
    // tinha terno). Faixa ≥ 2 (não-sena) zerada rejeita.
    for (const tier of [1, 5] as const) {
      const prize = draw.prizes.find((p) => p.tier === tier);
      if (!prize) {
        throw new ConsistencyError(`rateio completo sem a faixa ${tier} em ${draw.contest}`);
      }
    }
    for (const prize of draw.prizes) {
      if (prize.tier === 1 || prize.tier === 5) {
        continue; // senas: podem ter 0 ganhadores em concurso acumulado
      }
      if (prize.winners <= 0 || prize.prizeCents <= 0) {
        throw new ConsistencyError(
          `faixa ${prize.tier} completa com ganhadores/prêmio zerados em ${draw.contest}`,
        );
      }
    }
    assertSenasEAacumulado(draw.prizes, draw.contest, draw.special, draw.accumulated);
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
export function adaptCaixaDuplaSena(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaDuplaSenaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaDuplaSenaPayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const secondRaw = payload.listaDezenasSegundoSorteio;
  if (secondRaw === undefined || secondRaw === null) {
    throw new ConsistencyError(`2º sorteio ausente no payload da Dupla Sena ${payload.numero}`);
  }
  const secondNumbers = secondRaw.map((d) => Number(d)).sort((a, b) => a - b);
  // A ordem física vem concatenada: 6 do 1º sorteio + 6 do 2º (fixture 3030).
  const drawOrder = payload.dezenasSorteadasOrdemSorteio
    ?.slice(0, duplaSenaRules.drawSize)
    .map((d) => Number(d));
  const special = payload.indicadorConcursoEspecial === 2;

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: resolveDuplaSenaTier(r.faixa, r.descricaoFaixa),
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  // Parcial (P2): a heurística P22 não se aplica (igual às demais modalidades).
  assertSenasEAacumulado(parcial ? [] : prizes, payload.numero, special, payload.acumulado);

  const draw: DrawResult = {
    lottery: 'duplasena',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_DUPLA_SENA),
    special,
    numbers,
    drawOrder,
    secondNumbers,
    extra: null, // a Dupla Sena não tem extra (docs/12 §2.6)
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulado,
    nextContest: payload.numeroConcursoProximo ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_DUPLA_SENA),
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

  assertDuplaSenaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (mesma saída normalizada
 * do adapter oficial). As 12 dezenas do espelho são os DOIS sorteios
 * concatenados (confirmado pela fixture 3030.loteriascaixa).
 */
export function adaptCommunityDuplaSena(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityDuplaSenaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityDuplaSenaPayload = parsed.data;

  const g = duplaSenaRules.drawSize;
  const numbers = payload.dezenas
    .slice(0, g)
    .map((d) => Number(d))
    .sort((a, b) => a - b);
  const secondNumbers = payload.dezenas
    .slice(g)
    .map((d) => Number(d))
    .sort((a, b) => a - b);
  const drawOrder = payload.dezenasOrdemSorteio?.slice(0, g).map((d) => Number(d));
  const special = payload.concursoEspecial;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: resolveDuplaSenaTier(r.faixa, r.descricao),
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  assertSenasEAacumulado(parcial ? [] : prizes, payload.concurso, special, payload.acumulou);

  const draw: DrawResult = {
    lottery: 'duplasena',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_DUPLA_SENA),
    special,
    numbers,
    drawOrder,
    secondNumbers,
    extra: null,
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulou,
    nextContest: payload.proximoConcurso ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_DUPLA_SENA),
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

  assertDuplaSenaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
