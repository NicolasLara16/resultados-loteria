/**
 * Adapter e consistência da Dia de Sorte (docs/12 §4, D32): payload oficial
 * (ou espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA
 * o concurso inteiro (P2/P8).
 *
 * Regras confirmadas por fixtures reais (`tests/fixtures/diadesorte/`):
 * - Concurso 1 (`1.caixa.json`): `19/05/2018` (piso OBRIGATÓRIO do módulo),
 *   com as 5 faixas — 7, 6, 5, 4 acertos e **faixa 5 = "Mês da Sorte"**
 *   (P16 fechado por fixture: 1344 e 1 têm a mesma estrutura).
 * - Mês sorteado (`nomeTimeCoracaoMesSorte`): por NOME (`"Março"`, 1344;
 *   `"Outubro"`, 1343) ou pelo NÚMERO em texto (`"2"`, concurso 1). Os dois
 *   viram id 1–12 por `months.ts` (NFD, D15); rótulo desconhecido e mês
 *   ausente REJEITAM (`ConsistencyError`) — a Dia de Sorte sempre sorteia um
 *   mês.
 * - Mapeamento de faixa: pelos ACERTOS de `descricaoFaixa` (e pela faixa
 *   "Mês da Sorte"), NUNCA pelo número `faixa` cru (D46/P16). Rótulo
 *   desconhecido rejeita.
 * - P18/P22: `indicadorConcursoEspecial` = 2 → `special: true`; `winners = 0`
 *   na faixa 1 (7 acertos) ⇒ `accumulated = true` (1343).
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
import { diaDeSorteRules } from './rules';
import { monthIdFromLabel, monthLabel } from './months';
import {
  CaixaDiaDeSortePayloadSchema,
  CommunityDiaDeSortePayloadSchema,
  DiaDeSorteDrawSchema,
} from './schema';
import type { CaixaDiaDeSortePayload, CommunityDiaDeSortePayload } from './schema';

const DATA_CONCURSO_1 = '2018-05-19'; // confirmado pela fixture F6 diadesorte/1.caixa.json
const MIN_YEAR_DIA_DE_SORTE = 2018;

/** Chave normalizada (NFD, sem acento, minúsculas) da faixa do Mês da Sorte. */
const CHAVE_MES_DA_SORTE = 'mes da sorte';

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
 * `descricaoFaixa` → `tier` das regras (D46/P16): "Mês da Sorte" → tier 5;
 * "N acertos" (4–7) → tier pela quantidade de acertos. NUNCA pelo número
 * `faixa` cru. Rótulo desconhecido rejeita (fail-closed).
 */
export function resolveDiaDeSorteTier(descricaoFaixa: string): number {
  const chave = normalizarFaixa(descricaoFaixa);
  if (chave === CHAVE_MES_DA_SORTE) {
    const extra = diaDeSorteRules.prizeTiers.find((t) => t.kind === 'extra');
    if (!extra) {
      throw new ConsistencyError('rules da Dia de Sorte sem a faixa do Mês da Sorte (bug interno)');
    }
    return extra.tier;
  }
  const match = /^(\d+)\s+acertos?$/.exec(chave);
  if (!match) {
    throw new ConsistencyError(`faixa desconhecida: "${descricaoFaixa}"`);
  }
  const hits = Number(match[1]);
  const rule = diaDeSorteRules.prizeTiers.find((t) => t.kind === 'hits' && t.hits === hits);
  if (!rule) {
    throw new ConsistencyError(`faixa não prevista em diadesorte: "${descricaoFaixa}"`);
  }
  return rule.tier;
}

/**
 * Rótulo do mês sorteado → `{ id, label }` (D15): nome por NFD
 * (`monthIdFromLabel`) OU número em texto (`"2"` → id 2, concurso 1 de 2018).
 * O `label` do `Draw` é o rótulo canônico (`monthLabel`) quando o payload
 * traz o número, e o rótulo sanitizado do payload quando traz o nome.
 * Vazio/ausente/desconhecido REJEITA (a modalidade sempre sorteia um mês).
 */
export function monthExtraFromLabel(rawLabel: string | null | undefined): {
  id: number;
  label: string;
} {
  const label = sanitizeText(rawLabel, 100);
  if (label === undefined) {
    throw new ConsistencyError('mês da sorte ausente no payload da Dia de Sorte');
  }
  const numero = /^(\d{1,2})$/.exec(label);
  if (numero) {
    const id = Number(numero[1]);
    // `monthLabel` rejeita fora de 1–12 (fail-closed) e devolve o nome oficial.
    try {
      return { id, label: monthLabel(id) };
    } catch {
      throw new ConsistencyError(`mês da sorte desconhecido: "${label}"`);
    }
  }
  try {
    return { id: monthIdFromLabel(label), label };
  } catch {
    // Rótulo desconhecido vira ConsistencyError (docs/12 §2.7), não RangeError.
    throw new ConsistencyError(`mês da sorte desconhecido: "${label}"`);
  }
}

/** Consistência do `Draw` isolado da Dia de Sorte (D32/P22). */
export function assertDiaDeSorteConsistency(draw: DrawResult, nowIso: string): void {
  assertDrawBaseConsistency(draw, {
    drawSchema: DiaDeSorteDrawSchema,
    drawSize: diaDeSorteRules.drawSize,
    minDate: DATA_CONCURSO_1,
    nowIso,
  });

  if (draw.extra === null) {
    throw new ConsistencyError(`mês da sorte ausente em ${draw.contest}`);
  }

  if (draw.status === 'completo') {
    // P16 (fixture): as 5 faixas (7/6/5/4 acertos + Mês da Sorte) em completo.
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
export function adaptCaixaDiaDeSorte(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CaixaDiaDeSortePayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload da CAIXA rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CaixaDiaDeSortePayload = parsed.data;

  const numbers = payload.listaDezenas.map((d) => Number(d)).sort((a, b) => a - b);
  const drawOrder = payload.dezenasSorteadasOrdemSorteio?.map((d) => Number(d));
  const special = payload.indicadorConcursoEspecial === 2;
  const extra = monthExtraFromLabel(payload.nomeTimeCoracaoMesSorte);

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: resolveDiaDeSorteTier(r.descricaoFaixa),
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
    lottery: 'diadesorte',
    contest: payload.numero,
    drawDate: brDateToIso(payload.dataApuracao, MIN_YEAR_DIA_DE_SORTE),
    special,
    numbers,
    drawOrder,
    extra: { kind: 'month', ...extra },
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulado,
    nextContest: payload.numeroConcursoProximo ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_DIA_DE_SORTE),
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

  assertDiaDeSorteConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}

/**
 * Payload do espelho `loteriascaixa-api` → `Draw` (mesma saída normalizada
 * do adapter oficial; `mesSorte` segue a mesma normalização do D15).
 */
export function adaptCommunityDiaDeSorte(
  raw: unknown,
  source: DrawSource,
  options: AdaptOptions = {},
): DrawResult {
  const parsed = CommunityDiaDeSortePayloadSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConsistencyError(`payload do espelho rejeitado: ${zodBrief(parsed.error)}`);
  }
  const payload: CommunityDiaDeSortePayload = parsed.data;

  const prizes: PrizeTier[] = payload.premiacoes.map((r) => ({
    tier: resolveDiaDeSorteTier(r.descricao),
    description: sanitizeText(r.descricao, 100) ?? String(r.faixa),
    winners: r.ganhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  const parcial = isPartialPrizes(prizes);
  const special = payload.concursoEspecial;
  const extra = monthExtraFromLabel(payload.mesSorte);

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
    lottery: 'diadesorte',
    contest: payload.concurso,
    drawDate: brDateToIso(payload.data, MIN_YEAR_DIA_DE_SORTE),
    special,
    numbers: payload.dezenas.map((d) => Number(d)).sort((a, b) => a - b),
    drawOrder: payload.dezenasOrdemSorteio?.map((d) => Number(d)),
    extra: { kind: 'month', ...extra },
    prizes: parcial ? [] : prizes,
    accumulated: payload.acumulou,
    nextContest: payload.proximoConcurso ?? undefined,
    nextDrawDate:
      payload.dataProximoConcurso === undefined ||
      payload.dataProximoConcurso === null ||
      payload.dataProximoConcurso === ''
        ? undefined
        : brDateToIso(payload.dataProximoConcurso, MIN_YEAR_DIA_DE_SORTE),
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

  assertDiaDeSorteConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
