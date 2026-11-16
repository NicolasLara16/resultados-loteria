/**
 * Helpers comuns de adapter e consistência (docs/12 §4.1, D32).
 *
 * Domínio puro; sem I/O, sem `Date.now()`, sem `@/` e sem `server-only` (D26).
 * Uso exclusivo no servidor e na CLI (`CLIENT_LOTTERY_SERVER_RULE` bane no
 * cliente).
 */

import type { DrawResult, LotteryRules, PayloadSchema, PrizeTier } from './types';

const MAX_FUTURE_DAYS = 1;
const MS_PER_DAY = 86_400_000;

/** Erro de rejeição de payload/consistência (nada é gravado, P2/P8). */
export class ConsistencyError extends Error {}

/**
 * `dd/MM/aaaa` → `YYYY-MM-DD`, com calendário real (31/02 rejeita).
 *
 * P23: `minYear` é OBRIGATÓRIO por módulo — cada modalidade informa o ano do
 * próprio concurso 1 (Mega 1996, Quina 1994, Lotomania 1999, Lotofácil 2003).
 */
export function brDateToIso(brDate: string, minYear: number): string {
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
  if (year < minYear) {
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

/** Resumo curto do erro Zod para a mensagem de rejeição (sem payload inteiro). */
export function zodBrief(error: unknown): string {
  const issues =
    (error as { issues?: { path: (string | number | symbol)[]; message: string }[] }).issues ?? [];
  const first = issues[0];
  if (!first) {
    return 'payload inválido';
  }
  const path = first.path.join('.');
  return `${path || '(raiz)'}: ${first.message}`;
}

/**
 * Mapeia a descrição da faixa (`"5 acertos"`, `"1 acerto"`, …) para o `tier`
 * configurado em `rules.prizeTiers` — NUNCA pelo número `faixa` cru do
 * payload (concursos antigos podem ter menos faixas ou numeração diferente).
 * Rótulo desconhecido gera `ConsistencyError` (fail-closed).
 */
export function resolveHitTier(description: string, rules: LotteryRules): number {
  const cleaned = sanitizeText(description, 100);
  if (!cleaned) {
    throw new ConsistencyError(`faixa sem descrição: "${description}"`);
  }
  const match = /^(\d+)\s+acertos?$/i.exec(cleaned);
  if (!match) {
    throw new ConsistencyError(`faixa desconhecida: "${cleaned}"`);
  }
  const hits = Number(match[1]);
  const rule = rules.prizeTiers.find((t) => t.kind === 'hits' && t.hits === hits);
  if (!rule) {
    throw new ConsistencyError(`faixa não prevista em ${rules.id}: "${cleaned}"`);
  }
  return rule.tier;
}

/** Regra do parcial (P2): rateio vazio OU todas as faixas zeradas. */
export function isPartialPrizes(prizes: readonly PrizeTier[]): boolean {
  if (prizes.length === 0) {
    return true;
  }
  return prizes.every((p) => p.winners === 0 && p.prizeCents === 0);
}

/** Normaliza `listaMunicipioUFGanhadores` do payload da CAIXA. */
export function mapCaixaWinnerLocations(
  list: readonly { municipio: string; uf: string; ganhadores: number }[] | null | undefined,
): DrawResult['winnerLocations'] {
  const mapped = list
    ?.map((g) => ({
      city: sanitizeText(g.municipio, 100) ?? '',
      uf: sanitizeText(g.uf, 40) ?? '',
      winners: g.ganhadores,
    }))
    .filter((g) => g.city !== '' && g.uf !== '');
  return mapped && mapped.length > 0 ? mapped : undefined;
}

/** `local` do espelho comunitário ("ESPAÇO DA SORTE em SÃO PAULO, SP") → place/city. */
export function parseCommunityLocation(
  localRaw: string | null | undefined,
): DrawResult['location'] {
  const local = sanitizeText(localRaw, 200);
  const emMatch = local ? /(.+)\s+em\s+(.+)$/.exec(local) : null;
  return {
    place: emMatch ? (emMatch[1]?.trim() ?? undefined) : (local ?? undefined),
    city: emMatch ? (emMatch[2]?.trim() ?? undefined) : undefined,
  };
}

/** Consistência cruzada (docs/09 §1.2, regra 3): contest maior não pode ter data anterior. */
export function assertContestDateOrder(prev: DrawResult, next: DrawResult): void {
  if (next.contest > prev.contest && next.drawDate < prev.drawDate) {
    throw new ConsistencyError(
      `concurso ${next.contest} (${next.drawDate}) tem data anterior ao ${prev.contest} (${prev.drawDate})`,
    );
  }
}

export interface DrawBaseConsistencyOptions {
  drawSchema: PayloadSchema;
  drawSize: number;
  minDate: string;
  nowIso: string;
}

/**
 * Verificações comuns a qualquer `Draw` numérico isolado (schema, dezenas
 * distintas e ordenadas, `drawOrder` permutação, data ≥ concurso 1 e ≤ agora+1d,
 * faixas sem duplicata, formato parcial fail-closed).
 */
export function assertDrawBaseConsistency(
  draw: DrawResult,
  opts: DrawBaseConsistencyOptions,
): void {
  const parsed = opts.drawSchema.safeParse(draw);
  if (!parsed.success) {
    throw new ConsistencyError(`Draw rejeitado pelo schema: ${zodBrief(parsed.error)}`);
  }

  const numbers = draw.numbers;
  if (new Set(numbers).size !== opts.drawSize) {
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

  if (draw.drawDate < opts.minDate) {
    throw new ConsistencyError(`data anterior ao concurso 1 em ${draw.contest}`);
  }
  const nowMs = Date.parse(opts.nowIso);
  const drawMs = Date.parse(`${draw.drawDate}T23:59:59Z`);
  if (Number.isNaN(nowMs) || Number.isNaN(drawMs)) {
    throw new ConsistencyError(`data ilegível em ${draw.contest}`);
  }
  if (drawMs - nowMs > MAX_FUTURE_DAYS * MS_PER_DAY) {
    throw new ConsistencyError(
      `data mais de ${MAX_FUTURE_DAYS} dia(s) no futuro em ${draw.contest}`,
    );
  }

  const tiers = draw.prizes.map((p) => p.tier);
  if (new Set(tiers).size !== tiers.length) {
    throw new ConsistencyError(`faixas duplicadas no rateio de ${draw.contest}`);
  }

  if (draw.status === 'parcial') {
    const allZero = draw.prizes.every((p) => p.winners === 0 && p.prizeCents === 0);
    if (draw.prizes.length > 0 && !allZero) {
      throw new ConsistencyError(`formato de rateio parcial desconhecido em ${draw.contest}`);
    }
  }
}
