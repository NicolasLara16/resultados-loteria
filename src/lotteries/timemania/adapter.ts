/**
 * Adapter e consistência da Timemania (docs/12 §4, D32): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro (P2/P8).
 *
 * Regras confirmadas por fixtures reais (`tests/fixtures/timemania/`):
 * - Concurso 1 (`1.caixa.json`): `01/03/2008` (piso OBRIGATÓRIO do módulo),
 *   com as 6 faixas — 7, 6, 5, 4, 3 acertos e **faixa "Time do Coração"**
 *   (P16 fechado por fixture: 1 e 2466 têm a mesma estrutura).
 * - Mapeamento de faixa: pelos ACERTOS de `descricaoFaixa` e pelo rótulo
 *   "Time do Coração", NUNCA pelo número `faixa` cru (D46/P16). Rótulo
 *   desconhecido rejeita (`ConsistencyError`).
 * - **Time do Coração (P15/F7):** a lista oficial dos 80 times NÃO existe no
 *   repositório (captura F7 fechou como pendência — docs/12 §6.1) e NADA é
 *   inventado. O `Draw` carrega o RÓTULO normalizado do payload (trim +
 *   colapso de espaços internos: `"GUARANI          /SP"` → `"GUARANI /SP"`)
 *   com `id: 0` = sentinela "sem mapeamento". A conferência por time fica
 *   BLOQUEADA até a F7 (guarda fail-closed em `rules.checkBet`): a Timemania
 *   entra neste ciclo só com resultados/histórico e `enabled: false`.
 * - P22: faixa 1 (7 acertos) com 0 ganhadores ⇒ `accumulated = true`
 *   (concurso 1 e 2466). A faixa do Time (tier 6) pode ter 0 ganhadores sem
 *   indicar acumulado (sem evidência contrária, não é heurística).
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
import { timemaniaRules } from './rules';
import {
  CaixaTimemaniaPayloadSchema,
  CommunityTimemaniaPayloadSchema,
  TimemaniaDrawSchema,
} from './schema';
import type { CaixaTimemaniaPayload, CommunityTimemaniaPayload } from './schema';

const DATA_CONCURSO_1 = '2008-03-01'; // confirmado pela fixture F6 timemania/1.caixa.json
const MIN_YEAR_TIMEMANIA = 2008;

/** Chave normalizada (NFD, sem acento, minúsculas) da faixa do Time do Coração. */
const CHAVE_TIME_DO_CORACAO = 'time do coracao';

/** Normaliza o rótulo de faixa para comparação (NFD, espaços colapsados). */
function normalizarFaixa(descricao: string): string {
  return (sanitizeText(descricao, 100) ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * `descricaoFaixa` → `tier` das regras (D46/P16): "Time do Coração" → tier 6
 * (faixa extra); "N acertos" (3–7) → tier pela quantidade de acertos. NUNCA
 * pelo número `faixa` cru. Rótulo desconhecido rejeita (fail-closed).
 */
export function resolveTimemaniaTier(descricaoFaixa: string): number {
  const chave = normalizarFaixa(descricaoFaixa);
  if (chave === CHAVE_TIME_DO_CORACAO) {
    const extra = timemaniaRules.prizeTiers.find((t) => t.kind === 'extra');
    if (!extra) {
      throw new ConsistencyError('rules da Timemania sem a faixa do Time do Coração (bug interno)');
    }
    return extra.tier;
  }
  const match = /^(\d+)\s+acertos?$/.exec(chave);
  if (!match) {
    throw new ConsistencyError(`faixa desconhecida: "${descricaoFaixa}"`);
  }
  const hits = Number(match[1]);
  const rule = timemaniaRules.prizeTiers.find((t) => t.kind === 'hits' && t.hits === hits);
  if (!rule) {
    throw new ConsistencyError(`faixa não prevista em timemania: "${descricaoFaixa}"`);
  }
  return rule.tier;
}

/**
 * Rótulo do Time do Coração sorteado → `{ id: 0, label }` (P15/F7): trim +
 * colapso de espaços internos; NENHUM id é atribuído (a lista oficial não
 * existe e nada é inventado). Rótulo ausente REJEITA (a Timemania sempre
 * sorteia um time — fixtures 1, 2466 e 2468).
 */
export function teamExtraFromLabel(rawLabel: string | null | undefined): {
  id: 0;
  label: string;
} {
  const label = sanitizeText(rawLabel, 200);
  if (label === undefined) {
    throw new ConsistencyError('Time do Coração ausente no payload da Timemania');
  }
  return { id: 0, label: label.replace(/\s+/g, ' ').trim() };
}

/** Consistência do `Draw` isolado da Timemania (D32/P22). */
export function assertTimemaniaConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: TimemaniaDrawSchema,
    drawSize: timemaniaRules.drawSize,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });

  if (draw.extra === null || draw.extra.label.length === 0) {
    throw new ConsistencyError(`Time do Coração ausente em ${draw.contest}`);
  }
  if (draw.extra.id !== 0 && (draw.extra.id < 1 || draw.extra.id > 80)) {
    throw new ConsistencyError(`id do time fora de 0–80 em ${draw.contest} (P15/F7)`);
  }

  if (draw.status === 'completo') {
    // P16 (fixture): as 6 faixas (7/6/5/4/3 acertos + Time do Coração).
    for (const tier of [1, 2, 3, 4, 5, 6] as const) {
      const prize = draw.prizes.find((p) => p.tier === tier);
      if (!prize) {
        throw new ConsistencyError(`rateio completo sem a faixa ${tier} em ${draw.contest}`);
      }
    }
    for (const prize of draw.prizes) {
      if (prize.tier === 6) {
        continue; // faixa do Time: pode ter 0 ganhadores (sem evidência contrária)
      }
      if (prize.tier >= 2 && (prize.winners <= 0 || prize.prizeCents <= 0)) {
        throw new ConsistencyError(
          `faixa ${prize.tier} completa com ganhadores/prêmio zerados em ${draw.contest}`,
        );
      }
    }
    const sete = draw.prizes.find((p) => p.tier === 1);
    if (sete && sete.winners === 0 && draw.accumulated === false && draw.special === false) {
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
export function adaptCaixaTimemania(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaTimemaniaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaTimemaniaPayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const drawOrder = payload.dezenasSorteadasOrdemSorteio?.map((d) => Number(d));
  const special = payload.indicadorConcursoEspecial === 2;
  const extra = teamExtraFromLabel(payload.nomeTimeCoracaoMesSorte);

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: resolveTimemaniaTier(r.descricaoFaixa),
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);

  const sete = prizes.find((p) => p.tier === 1);
  if (sete && sete.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulado : true;
    if (payload.acumulado !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulado do payload (${payload.acumulado}) diverge da regra da faixa 1 em ${payload.numero}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'timemania',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_TIMEMANIA),
    special,
    numbers,
    drawOrder,
    extra: { kind: 'team', ...extra },
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulado,
    nextContest: payload.numeroConcursoProximo ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_TIMEMANIA),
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

  assertTimemaniaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (mesma saída normalizada
 * do adapter oficial; `timeCoracao` segue a mesma normalização do P15/F7).
 */
export function adaptCommunityTimemania(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityTimemaniaPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityTimemaniaPayload = parsed.data;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: resolveTimemaniaTier(r.descricao),
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  const special = payload.concursoEspecial;
  const extra = teamExtraFromLabel(payload.timeCoracao);

  const sete = prizes.find((p) => p.tier === 1);
  if (sete && sete.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulou : true;
    if (payload.acumulou !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulou do espelho (${payload.acumulou}) diverge da regra da faixa 1 em ${payload.concurso}`,
      );
    }
  }

  const draw: DrawResult = {
    lottery: 'timemania',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_TIMEMANIA),
    special,
    numbers: payload.dezenas.map((d) => Number(d)).sort((a, b) => a - b),
    drawOrder: payload.dezenasOrdemSorteio?.map((d) => Number(d)),
    extra: { kind: 'team', ...extra },
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulou,
    nextContest: payload.proximoConcurso ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_TIMEMANIA),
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

  assertTimemaniaConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
