/**
 * Motor genérico de validação e conferência (docs/12 §2.1, D31): o
 * `rules.ts` de cada modalidade é só configuração `LotteryRules`, e este
 * módulo contém TODA a lógica pura, importável pelo cliente.
 *
 * - Domínio PURO: sem I/O, sem `Date`, sem aleatoriedade (a Surpresinha
 *   recebe `randomInt` injetado, §9.1) e sem mutar entradas.
 * - `g = rules.pick.min` é o tamanho do jogo simples (R1), não o sorteio.
 * - `winCounts(n, k, g, hits)` é reutilizado sem mudança (§2.9 oráculo).
 * - D33: aposta múltipla = soma das simples, INCLUSIVE nos extras (o mês
 *   acertado rende `C(n, 7)` prêmios; trevos multiplicam por `C(t, 2)`).
 * - Falha fechada: `checkNumericBet` pressupõe aposta válida e lança
 *   `RangeError` se não for; concurso `completo` sem a faixa → erro.
 */

import type {
  Bet,
  CheckOutcome,
  DrawResult,
  LotteryRules,
  TierRule,
  TierWin,
  ValidationError,
} from './types';
import { combinations, winCounts } from './combinatorics';

/** Resultado de validação (mesma forma do contrato `LotteryRules.validate`). */
export type ValidationResult = { valid: true } | { valid: false; errors: ValidationError[] };

/** Exibe a dezena com 2 dígitos para a mensagem (Lotomania mostra "00"). */
function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** A modalidade tem campo de trevos na aposta? */
function hasTrevos(rules: LotteryRules): boolean {
  return rules.extra?.kind === 'trevos';
}

/** A modalidade tem extra simples (time/mês) obrigatório? */
function hasSimpleExtra(rules: LotteryRules): boolean {
  return rules.extra !== undefined && (rules.extra.kind === 'team' || rules.extra.kind === 'month');
}

/** Extra simples (time/mês) com narrowing para o motor. */
function simpleExtra(rules: LotteryRules) {
  const extra = rules.extra;
  if (extra !== undefined && (extra.kind === 'team' || extra.kind === 'month')) {
    return {
      kind: extra.kind as 'team' | 'month',
      min: extra.min,
      max: extra.max,
      universe: extra.universe,
    };
  }
  return undefined;
}

/**
 * Valida a aposta contra a configuração e devolve TODOS os erros (docs/12
 * §2.1), com mensagens pt-BR prontas para `aria-live`:
 * - dezenas: inteiras, dentro de `universe`, sem repetição, quantidade
 *   entre `pick.min` e `pick.max` (min = max → "marque exatamente N");
 * - campo que a modalidade não tem (ex.: `trevos` na Quina) é ERRO;
 * - extra: time/mês obrigatório e único dentro de `extra.universe`;
 *   trevos 2–6, distintos, de 1 a 6;
 * - `allowedCombos`, quando existir (P17).
 */
export function validateNumericBet(bet: Bet, rules: LotteryRules): ValidationResult {
  const errors: ValidationError[] = [];
  const numbers = bet.numbers;

  if (!Array.isArray(numbers)) {
    return {
      valid: false,
      errors: [{ field: 'numbers', message: 'A aposta não tem dezenas válidas.' }],
    };
  }

  const seen = new Set<number>();
  const repeated = new Set<number>();
  for (const n of numbers) {
    if (!Number.isInteger(n)) {
      errors.push({
        field: 'numbers',
        message: `A dezena ${String(n)} não é um número inteiro. Marque dezenas inteiras de ${rules.universe.min} a ${rules.universe.max}.`,
      });
      continue;
    }
    if (n < rules.universe.min || n > rules.universe.max) {
      errors.push({
        field: 'numbers',
        message: `A dezena ${pad(n)} está fora da faixa permitida (${rules.universe.min} a ${rules.universe.max}).`,
      });
      continue;
    }
    if (seen.has(n)) {
      repeated.add(n);
    } else {
      seen.add(n);
    }
  }
  for (const d of [...repeated].sort((a, b) => a - b)) {
    errors.push({
      field: 'numbers',
      message: `A dezena ${pad(d)} está repetida. Remova a duplicata.`,
    });
  }

  const min = rules.pick.min;
  const max = rules.pick.max;
  if (numbers.length < min) {
    const alvo = min === max ? `marque exatamente ${min}` : `marque pelo menos ${min}`;
    errors.push({
      field: 'numbers',
      message: `A aposta tem ${numbers.length} ${numbers.length === 1 ? 'dezena' : 'dezenas'}; ${alvo}.`,
    });
  } else if (numbers.length > max) {
    errors.push({
      field: 'numbers',
      message: `A aposta tem ${numbers.length} dezenas; marque no máximo ${max}.`,
    });
  }

  // Campo que a modalidade NÃO tem é erro, nunca ignorado (docs/12 §2.1):
  if (!hasTrevos(rules) && bet.trevos !== undefined) {
    errors.push({
      field: 'trevos',
      message: 'Esta modalidade não usa trevos.',
    });
  }
  if (rules.extra === undefined && bet.extra !== undefined) {
    errors.push({
      field: 'extra',
      message: 'Esta modalidade não tem extra (time/mês).',
    });
  }

  if (hasSimpleExtra(rules)) {
    const extra = simpleExtra(rules);
    if (extra === undefined) {
      // Inalcançável (hasSimpleExtra = true), mantido por segurança de tipos.
      errors.push({ field: 'extra', message: 'Extra inválido para esta modalidade.' });
    } else if (bet.extra === undefined) {
      errors.push({
        field: 'extra',
        message: extra.kind === 'team' ? 'Escolha o Time do Coração.' : 'Escolha o Mês da Sorte.',
      });
    } else if (
      !Number.isInteger(bet.extra) ||
      bet.extra < extra.universe.min ||
      bet.extra > extra.universe.max
    ) {
      errors.push({
        field: 'extra',
        message:
          extra.kind === 'team'
            ? `O Time do Coração deve ser um id entre ${extra.universe.min} e ${extra.universe.max}.`
            : `O Mês da Sorte deve ser um número entre ${extra.universe.min} e ${extra.universe.max}.`,
      });
    }
  }

  if (hasTrevos(rules)) {
    const trevos = bet.trevos ?? undefined;
    const extra = rules.extra;
    if (trevos === undefined) {
      errors.push({
        field: 'trevos',
        message: `Marque ${extra?.min ?? 2} trevos.`,
      });
    } else if (trevos.length < (extra?.min ?? 2)) {
      errors.push({
        field: 'trevos',
        message: `A aposta tem ${trevos.length} ${trevos.length === 1 ? 'trevo' : 'trevos'}; marque pelo menos ${extra?.min ?? 2}.`,
      });
    } else if (trevos.length > (extra?.max ?? 6)) {
      errors.push({
        field: 'trevos',
        message: `A aposta tem ${trevos.length} trevos; marque no máximo ${extra?.max ?? 6}.`,
      });
    } else {
      for (const t of trevos) {
        if (
          !Number.isInteger(t) ||
          t < (extra?.universe.min ?? 1) ||
          t > (extra?.universe.max ?? 6)
        ) {
          errors.push({
            field: 'trevos',
            message: `O trevo ${String(t)} está fora da faixa permitida (${extra?.universe.min ?? 1} a ${extra?.universe.max ?? 6}).`,
          });
        }
      }
      if (new Set(trevos).size !== trevos.length) {
        errors.push({
          field: 'trevos',
          message: 'Há trevos repetidos. Remova a duplicata.',
        });
      }
      if (bet.numbers.length > 0 && rules.allowedCombos !== undefined) {
        const combo = rules.allowedCombos.find(
          (c) => c.numbers === numbers.length && c.trevos === trevos.length,
        );
        if (!combo) {
          errors.push({
            field: 'trevos',
            message: `A combinação de ${numbers.length} dezenas com ${trevos.length} trevos não é permitida.`,
          });
        }
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return { valid: true };
}

/** Faixas `hits` válidas para o sorteio `d` (Dupla Sena tem draw 1 e 2). */
function hitsForDraw(tiers: readonly TierRule[], draw: 1 | 2): number[] {
  return tiers
    .filter((t): t is Extract<TierRule, { kind: 'hits' }> => t.kind === 'hits')
    .filter((t) => t.draw === undefined || t.draw === draw)
    .map((t) => t.hits);
}

/** Interseção ordenada crescente (sem mutar as entradas). */
function sortedIntersection(betNumbers: readonly number[], drawn: readonly number[]): number[] {
  return betNumbers.filter((n) => drawn.includes(n)).sort((a, b) => a - b);
}

/**
 * Nº de jogos simples equivalentes (docs/12 §2.1): `C(n, g)` e, na
 * +Milionária, `C(n, g) × C(t, 2)`. A UI usa no contador e no preço.
 */
export function countGames(bet: Bet, rules: LotteryRules): number {
  const games = combinations(bet.numbers.length, rules.pick.min);
  if (hasTrevos(rules) && bet.trevos !== undefined) {
    return games * combinations(bet.trevos.length, 2);
  }
  return games;
}

/**
 * Confere a aposta contra o concurso pelo motor (docs/12 §2.1). Pressupõe
 * aposta válida; aposta inválida lança `RangeError` (falha fechada).
 */
export function checkNumericBet(bet: Bet, draw: DrawResult, rules: LotteryRules): CheckOutcome {
  const verdict = validateNumericBet(bet, rules);
  if (!verdict.valid) {
    const first = verdict.errors[0]?.message ?? 'aposta inválida';
    throw new RangeError(`check(): aposta inválida (${verdict.errors.length} erro(s)): ${first}`);
  }

  // Falha fechada: concurso sem o número esperado de dezenas sorteadas (ex.:
  // `numbers: []`) nunca vira "0 acertos" silencioso.
  if (
    draw.numbers.length !== rules.drawSize ||
    (draw.secondNumbers !== undefined && draw.secondNumbers.length !== rules.drawSize)
  ) {
    throw new RangeError(
      `check(): concurso ${draw.contest} sem ${rules.drawSize} dezenas sorteadas (falha fechada)`,
    );
  }

  const emApuracao = draw.status === 'parcial';
  const games = countGames(bet, rules);
  const g = rules.pick.min;
  const n = bet.numbers.length;

  // Sorteios: Dupla Sena tem 2 (secondNumbers); as demais, 1.
  const draws: { draw: 1 | 2; numbers: readonly number[] }[] = [{ draw: 1, numbers: draw.numbers }];
  if (draw.secondNumbers !== undefined) {
    draws.push({ draw: 2, numbers: draw.secondNumbers });
  }

  // Trevos (+Milionária): T(j) = jogos de trevos com j acertos.
  const trevos = bet.trevos ?? [];
  const drawnTrevos = draw.trevos ?? [];
  const trevoHits = trevos.filter((t) => drawnTrevos.includes(t));
  const kt = trevoHits.length;
  const trevoCounts = hasTrevos(rules) ? winCounts(trevos.length, kt, 2, [0, 1, 2]) : [];

  // Extras: id comparado (D15); o extra acertado rende `games` prêmios (D33).
  const hitExtra =
    hasSimpleExtra(rules) &&
    bet.extra !== undefined &&
    draw.extra !== null &&
    bet.extra === draw.extra.id;

  // Prêmios por faixa (todas, na ordem de prizeTiers):
  const perDrawWins = new Map<number, number>(); // tier → soma de prêmios
  const perDrawMeta = new Map<number, Extract<TierRule, { kind: 'hits' }>>();
  for (const tier of rules.prizeTiers) {
    if (tier.kind === 'extra') {
      continue;
    }
    perDrawMeta.set(tier.tier, tier);
  }

  let total = 0;
  const perDraw: { draw: 1 | 2; hits: number; matchedNumbers: number[] }[] = [];
  for (const d of draws) {
    const hits = sortedIntersection(bet.numbers, d.numbers).length;
    perDraw.push({
      draw: d.draw,
      hits,
      matchedNumbers: sortedIntersection(bet.numbers, d.numbers),
    });
    const counts = winCounts(n, hits, g, hitsForDraw(rules.prizeTiers, d.draw));
    const countByHits = new Map(counts.map((c) => [c.hits, c.count]));
    for (const tier of rules.prizeTiers) {
      if (tier.kind !== 'hits') continue;
      if (tier.draw !== undefined && tier.draw !== d.draw) continue;
      const count =
        (countByHits.get(tier.hits) ?? 0) *
        (tier.trevos
          ? (tier.trevos as readonly number[]).reduce(
              (sum, j) => sum + (trevoCounts.find((t) => t.hits === j)?.count ?? 0),
              0,
            )
          : 1);
      perDrawWins.set(tier.tier, (perDrawWins.get(tier.tier) ?? 0) + count);
    }
  }

  const prizeByTier = new Map(draw.prizes.map((p) => [p.tier, p]));
  const wins: TierWin[] = rules.prizeTiers.map((tier) => {
    if (tier.kind === 'extra') {
      const count = hitExtra ? games : 0;
      let unitPrizeCents: number | null = null;
      if (!emApuracao) {
        const prize = prizeByTier.get(tier.tier);
        if (!prize) {
          throw new RangeError(
            `check(): rateio do concurso ${draw.contest} não tem a faixa ${tier.tier} (falha fechada)`,
          );
        }
        unitPrizeCents = prize.prizeCents;
        total += count * prize.prizeCents;
      }
      return {
        tier: tier.tier,
        kind: 'extra',
        hits: null,
        label: tier.label,
        count,
        unitPrizeCents,
      };
    }
    const count = perDrawWins.get(tier.tier) ?? 0;
    let unitPrizeCents: number | null = null;
    if (!emApuracao) {
      const prize = prizeByTier.get(tier.tier);
      if (!prize) {
        throw new RangeError(
          `check(): rateio do concurso ${draw.contest} não tem a faixa ${tier.tier} (falha fechada)`,
        );
      }
      unitPrizeCents = prize.prizeCents;
      total += count * prize.prizeCents;
    }
    const win: TierWin = {
      tier: tier.tier,
      kind: 'hits',
      hits: tier.hits,
      label: tier.label,
      count,
      unitPrizeCents,
    };
    if (tier.draw !== undefined) {
      win.draw = tier.draw;
    }
    if (tier.trevos !== undefined) {
      win.trevos = [...tier.trevos];
    }
    return win;
  });

  const first = draws[0];
  if (!first) {
    throw new RangeError('check(): concurso sem dezenas sorteadas');
  }
  const outcome: CheckOutcome = {
    games,
    hits: sortedIntersection(bet.numbers, first.numbers).length,
    matchedNumbers: sortedIntersection(bet.numbers, first.numbers),
    wins,
    prizeStatus: emApuracao ? 'em-apuracao' : 'oficial',
    estimatedTotalCents: emApuracao ? null : total,
  };
  if (draws.length > 1) {
    outcome.perDraw = perDraw;
  }
  if (hasTrevos(rules)) {
    outcome.hitsTrevos = kt;
    outcome.matchedTrevos = [...trevoHits].sort((a, b) => a - b);
  }
  if (hasSimpleExtra(rules)) {
    outcome.hitExtra = hitExtra;
  }
  return outcome;
}

/**
 * Progresso do volante para a UI (docs/12 §9.1): o que falta marcar e se a
 * aposta está completa. A mensagem final de erro continua sendo do `validate`.
 */
export interface BetProgress {
  /** Dezenas que ainda faltam para `pick.min` (0 = completo). */
  missingNumbers: number;
  /** Extra que falta ('team' | 'month' | 'trevos') ou `null` se completo. */
  missingExtra: 'team' | 'month' | 'trevos' | null;
  /** Atingiu o limite de dezenas (`pick.max`)? */
  atMax: boolean;
  /** Aposta estruturalmente completa (dezenas + extra). */
  valid: boolean;
}

export function betProgress(bet: Bet, rules: LotteryRules): BetProgress {
  const missingNumbers = Math.max(0, rules.pick.min - bet.numbers.length);
  let missingExtra: BetProgress['missingExtra'] = null;
  if (rules.extra !== undefined) {
    if (rules.extra.kind === 'trevos') {
      const marked = bet.trevos?.length ?? 0;
      if (marked < rules.extra.min) {
        missingExtra = 'trevos';
      }
    } else if (bet.extra === undefined) {
      missingExtra = rules.extra.kind;
    }
  }
  const atMax = bet.numbers.length >= rules.pick.max;
  const valid = missingNumbers === 0 && missingExtra === null;
  return { missingNumbers, missingExtra, atMax, valid };
}

/**
 * Surpresinha (docs/12 §9.1): preenche `pick.min` dezenas do universo e o
 * extra mínimo (1 time, 1 mês ou 2 trevos), com a fonte de aleatoriedade
 * INJETADA (`randomInt(min, max)` inclusivo). O resultado passa no `validate`.
 * As `rules` continuam sem aleatoriedade.
 */
export function surpresinha(
  rules: LotteryRules,
  randomInt: (min: number, max: number) => number,
): Bet {
  // Guarda contra RNG defeituoso: valor fora do universo (ou não inteiro)
  // rejeita na hora; RNG que repete indefinidamente esgota o limite de
  // tentativas. Sem isso, `while (size < n)` pendurava para sempre (travou a
  // rodada de cobertura de 13/11 com `() => 999`).
  const draw = (min: number, max: number): number => {
    const value = randomInt(min, max);
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new RangeError(`surpresinha: RNG devolveu ${String(value)} fora de ${min}–${max}`);
    }
    return value;
  };
  const fillDistinct = (count: number, min: number, max: number): number[] => {
    const set = new Set<number>();
    const maxAttempts = 1000 * Math.max(1, count);
    for (let attempt = 0; set.size < count; attempt += 1) {
      if (attempt >= maxAttempts) {
        throw new RangeError('surpresinha: RNG não gerou valores distintos suficientes');
      }
      set.add(draw(min, max));
    }
    return [...set].sort((a, b) => a - b);
  };
  const bet: Bet = {
    numbers: fillDistinct(rules.pick.min, rules.universe.min, rules.universe.max),
  };
  if (rules.extra !== undefined) {
    if (rules.extra.kind === 'trevos') {
      bet.trevos = fillDistinct(
        rules.extra.min,
        rules.extra.universe.min,
        rules.extra.universe.max,
      );
    } else {
      bet.extra = draw(rules.extra.universe.min, rules.extra.universe.max);
    }
  }
  const verdict = validateNumericBet(bet, rules);
  if (!verdict.valid) {
    // Guarda de invariante: nunca deve acontecer com um preenchimento correto.
    throw new RangeError('surpresinha: aposta gerada não passou no validate (bug interno)');
  }
  return bet;
}
