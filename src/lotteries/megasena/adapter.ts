/**
 * Adapter e consistência da Mega-Sena (docs/09 §1.2): payload oficial (ou
 * espelho) → `Draw` normalizado. FALHA FECHADA: payload inválido REJEITA o
 * concurso inteiro — nada é gravado (P2/P8). Domínio puro; sem I/O e sem
 * `Date.now()` (o "agora" para a regra de data futura vem do parâmetro).
 */

import type { DrawResult, DrawSource, PrizeTier } from '../core/types';
import { CaixaMegaSenaPayloadSchema, CommunityMegaSenaPayloadSchema, DrawSchema } from './schema';
import type { CaixaMegaSenaPayload, CommunityMegaSenaPayload } from './schema';

const DATA_CONCURSO_1 = '1996-03-11'; // data oficial do concurso 1 (a confirmar no backfill)
/** P23: piso de data da MEGA (por módulo; a função comum não tem piso fixo). */
const MIN_YEAR_MEGA = 1996;
const MAX_FUTURE_DAYS = 1;
const MS_PER_DAY = 86_400_000;

/** Erro de rejeição de payload/consistência (nada é gravado). */
export class ConsistencyError extends Error {}

/**
 * `dd/MM/aaaa` → `YYYY-MM-DD`, com calendário real (31/02 rejeita).
 *
 * P23 (docs/12 §11, ordem do manager): o piso de data é POR MÓDULO — esta
 * função comum NÃO tem piso fixo de 1996 (a Quina começa em 13/03/1994,
 * confirmado pela fixture F6 `quina/1`). Cada adapter passa o piso da própria
 * modalidade; a Mega usa 1996 (concurso 1: 11/03/1996).
 */
export function brDateToIso(brDate: string, minYear?: number): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(brDate);
  if (!match) {
    throw new ConsistencyError(`data inválida: "${brDate}"`);
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new ConsistencyError(`data inexistente no calendário: "${brDate}"`);
  }
  if (minYear !== undefined && year < minYear) {
    throw new ConsistencyError(`data anterior à Loterias CAIXA: "${iso}"`);
  }
  return iso;
}

/** Texto do payload: trim + remove caracteres de controle (`\u0000`) + limite. */
export function sanitizeText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const cleaned = value.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (cleaned.length === 0) {
    return undefined;
  }
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

/**
 * R$ (float do payload) → centavos inteiros (D27). REJEITA valor com mais de
 * 2 casas decimais (o payload da CAIXA usa 2): arredondar silenciosamente
 * esconderia divergência entre fontes (P12).
 */
export function reaisToCents(value: number): number {
  const cents = value * 100;
  if (Math.abs(cents - Math.round(cents)) > 1e-6) {
    throw new ConsistencyError(`valor com mais de 2 casas decimais: ${value}`);
  }
  return Math.round(cents);
}

/** Consistência do `Draw` isolado (docs/09 §1.2, regras 1–6). */
export function assertDrawConsistency(draw: DrawResult, nowIso: string): void {
  const parsed = DrawSchema.safeParse(draw);
  if (!parsed.success) {
    throw new ConsistencyError(`Draw rejeitado pelo schema: ${zodBrief(parsed.error)}`);
  }

  // 1. numbers: 6 inteiros distintos em 1..60, ordenados; drawOrder é permutação.
  const numbers = draw.numbers;
  if (new Set(numbers).size !== 6) {
    throw new ConsistencyError(`dezenas repetidas em ${draw.contest}`);
  }
  if (numbers.some((n, i) => i > 0 && n <= (numbers[i - 1] as number))) {
    throw new ConsistencyError(`dezenas fora de ordem crescente em ${draw.contest}`);
  }
  if (draw.drawOrder !== undefined) {
    const order = [...draw.drawOrder].sort((a, b) => a - b);
    if (order.some((n, i) => n !== numbers[i])) {
      throw new ConsistencyError(`drawOrder não é permutação de numbers em ${draw.contest}`);
    }
  }

  // 2. drawDate: válida, ≥ concurso 1, no máximo 1 dia no futuro do relógio da ingestão.
  if (draw.drawDate < DATA_CONCURSO_1) {
    throw new ConsistencyError(`data anterior ao concurso 1 em ${draw.contest}`);
  }
  const nowMs = Date.parse(nowIso);
  const drawMs = Date.parse(`${draw.drawDate}T23:59:59Z`);
  if (Number.isNaN(nowMs) || Number.isNaN(drawMs)) {
    throw new ConsistencyError(`data ilegível em ${draw.contest}`);
  }
  if (drawMs - nowMs > MAX_FUTURE_DAYS * MS_PER_DAY) {
    throw new ConsistencyError(
      `data mais de ${MAX_FUTURE_DAYS} dia(s) no futuro em ${draw.contest}`,
    );
  }

  // 4. prizes: completo exige faixas 1,2,3 uma única vez, coerentes; parcial = vazio/zerado.
  const tiers = draw.prizes.map((p) => p.tier);
  if (new Set(tiers).size !== tiers.length) {
    throw new ConsistencyError(`faixas duplicadas no rateio de ${draw.contest}`);
  }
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
  } else {
    // parcial: aceita apenas [] ou todas as faixas zeradas (heurística P2; o
    // resto é formato desconhecido e REJEITA, sem adivinhar campos).
    const allZero = draw.prizes.every((p) => p.winners === 0 && p.prizeCents === 0);
    if (draw.prizes.length > 0 && !allZero) {
      throw new ConsistencyError(`formato de rateio parcial desconhecido em ${draw.contest}`);
    }
  }
}

/** Consistência cruzada (docs/09 §1.2, regra 3): contest maior não pode ter data anterior. */
export function assertContestDateOrder(prev: DrawResult, next: DrawResult): void {
  if (next.contest > prev.contest && next.drawDate < prev.drawDate) {
    throw new ConsistencyError(
      `concurso ${next.contest} (${next.drawDate}) tem data anterior ao ${prev.contest} (${prev.drawDate})`,
    );
  }
}

/** Resumo curto do erro Zod para a mensagem de rejeição (sem payload inteiro). */
function zodBrief(error: unknown): string {
  const issues =
    (error as { issues?: { path: (string | number | symbol)[]; message: string }[] }).issues ?? [];
  const first = issues[0];
  if (!first) {
    return 'payload inválido';
  }
  const path = first.path.join('.');
  return `${path || '(raiz)'}: ${first.message}`;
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
  // (3084), 2 = especial (2955 = Mega da Virada 2025). Mapeamento registrado;
  // qualquer outro valor NÃO é inferido (special=false + campo preservado no
  // raw para auditoria) até nova confirmação com o manager.
  const special = payload.indicadorConcursoEspecial === 2;

  const prizes: PrizeTier[] = payload.listaRateioPremio.map((r) => ({
    tier: r.faixa,
    description: sanitizeText(r.descricaoFaixa, 100) ?? String(r.faixa),
    winners: r.numeroDeGanhadores,
    prizeCents: reaisToCents(r.valorPremio),
  }));

  // Regra do parcial (P2): rateio vazio OU totalmente zerado → prizes: [].
  const allZero = prizes.length > 0 && prizes.every((p) => p.winners === 0 && p.prizeCents === 0);
  const parcial = prizes.length === 0 || allZero;

  // Faixa 1 sem ganhadores implica acumulado — EXCETO concurso especial
  // (Mega da Virada não acumula). Divergência com o payload rejeita.
  const sena = prizes.find((p) => p.tier === 1);
  if (sena && sena.winners === 0 && !parcial) {
    const expectedAccumulated = special ? payload.acumulado : true;
    if (payload.acumulado !== expectedAccumulated) {
      throw new ConsistencyError(
        `acumulado do payload (${payload.acumulado}) diverge da regra da faixa 1 em ${payload.numero}`,
      );
    }
  }

  const winnerLocations = payload.listaMunicipioUFGanhadores
    ?.map((g) => ({
      city: sanitizeText(g.municipio, 100) ?? '',
      uf: sanitizeText(g.uf, 40) ?? '',
      winners: g.ganhadores,
    }))
    .filter((g) => g.city !== '' && g.uf !== '');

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
    winnerLocations: winnerLocations && winnerLocations.length > 0 ? winnerLocations : undefined,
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
  const allZero = prizes.length > 0 && prizes.every((p) => p.winners === 0 && p.prizeCents === 0);
  const parcial = prizes.length === 0 || allZero;

  // O espelho traz `concursoEspecial` booleano (sem o indicador numérico).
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

  // `local` do espelho: "ESPAÇO DA SORTE em SÃO PAULO, SP" → place/city.
  const local = sanitizeText(payload.local, 200);
  const emMatch = local ? /(.+)\s+em\s+(.+)$/.exec(local) : null;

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
    location: {
      place: emMatch ? (emMatch[1]?.trim() ?? undefined) : (local ?? undefined),
      city: emMatch ? (emMatch[2]?.trim() ?? undefined) : undefined,
    },
    winnerLocations: undefined,
    status: parcial ? 'parcial' : 'completo',
    source,
  };

  assertDrawConsistency(draw, options.nowIso ?? source.fetchedAt);
  return draw;
}
