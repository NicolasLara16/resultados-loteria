/**
 * Testes das regras da Lotofácil contra os concursos REAIS capturados no
 * Ciclo 3.1-A (docs/14 §4.1): 3826 (10/11/2026, servicebus2) e 3780
 * (Independência 2026, 15/09/2026, F5). Rateio oficial do payload (P16:
 * tier = faixa 1–5).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw, PrizeTier } from '../../core/types';
import { lotofacilRules, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Rateio oficial do concurso 3826 (fixture F1, valores reais em centavos). */
const PRIZES_3826: PrizeTier[] = [
  { tier: 1, description: '15 acertos', winners: 3, prizeCents: 40818503 },
  { tier: 2, description: '14 acertos', winners: 355, prizeCents: 103324 },
  { tier: 3, description: '13 acertos', winners: 11132, prizeCents: 3500 },
  { tier: 4, description: '12 acertos', winners: 118233, prizeCents: 1400 },
  { tier: 5, description: '11 acertos', winners: 575335, prizeCents: 700 },
];

/** Concurso 3826, completo e verificado (fixture real). */
function draw3826(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'lotofacil',
    contest: 3826,
    drawDate: '2026-11-10',
    special: false,
    numbers: [1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 21, 22, 24, 25],
    extra: null,
    prizes: PRIZES_3826,
    accumulated: false,
    nextContest: 3827,
    status: 'completo',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil/3826',
      fetchedAt: '2026-11-13T12:58:28-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/** Aposta com as `k` primeiras sorteadas do 3826 + extras NÃO sorteadas. */
function betWith(hits: number[], extraCount: number): Bet {
  const drawn = new Set(draw3826().numbers);
  const extras: number[] = [];
  for (let n = 1; extras.length < extraCount && n <= 25; n++) {
    if (!drawn.has(n) && !hits.includes(n)) {
      extras.push(n);
    }
  }
  return { numbers: [...hits, ...extras].sort((a, b) => a - b) };
}

describe('validate — erros pt-BR (docs/12 §2.3)', () => {
  it('aposta válida de 15 e de 20 dezenas', () => {
    expect(validateBet({ numbers: draw3826().numbers })).toEqual({ valid: true });
    expect(validateBet(betWith(draw3826().numbers, 5))).toEqual({ valid: true });
  });

  it('14 dezenas é INVÁLIDA (pickMin 15) e 21 é inválida (pickMax 20)', () => {
    const v14 = validateBet(betWith(draw3826().numbers.slice(0, 10), 4));
    expect(v14.valid).toBe(false);
    if (!v14.valid) {
      expect(v14.errors.some((e) => e.message.includes('pelo menos 15'))).toBe(true);
    }
    const v21 = validateBet(betWith(draw3826().numbers, 6));
    expect(v21.valid).toBe(false);
    if (!v21.valid) {
      expect(v21.errors.some((e) => e.message.includes('no máximo 20'))).toBe(true);
    }
  });

  it('dezena fora do universo (0 e 26) e duplicada são erros', () => {
    const v0 = validateBet(betWith([0], 14));
    expect(v0.valid).toBe(false);
    if (!v0.valid) expect(v0.errors.some((e) => e.message.includes('00'))).toBe(true);
    const v26 = validateBet(betWith([26], 14));
    expect(v26.valid).toBe(false);
    if (!v26.valid) expect(v26.errors.some((e) => e.message.includes('26'))).toBe(true);
    const dup = validateBet({
      numbers: [...draw3826().numbers.slice(0, 14), 1],
    });
    expect(dup.valid).toBe(false);
    if (!dup.valid) expect(dup.errors.some((e) => e.message.includes('repetida'))).toBe(true);
  });

  it('campo que a modalidade NÃO tem é erro (trevos e extra)', () => {
    const v = validateBet({ numbers: draw3826().numbers, trevos: [1, 2] });
    expect(v.valid).toBe(false);
    if (!v.valid) {
      expect(v.errors.some((e) => e.field === 'trevos')).toBe(true);
    }
    const v2 = validateBet({ numbers: draw3826().numbers, extra: 1 });
    expect(v2.valid).toBe(false);
    if (!v2.valid) {
      expect(v2.errors.some((e) => e.field === 'extra')).toBe(true);
    }
  });
});

describe('check — casos T6–T8 contra o sorteio REAL 3826 (docs/00 §12 corrigidos)', () => {
  it('T6: exatamente as 15 sorteadas → 15 acertos, 1ª faixa (count 1)', () => {
    const outcome = checkBet({ numbers: draw3826().numbers }, draw3826());
    expect(outcome.hits).toBe(15);
    expect(outcome.games).toBe(1);
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 15,
      label: '15 acertos',
      count: 1,
      unitPrizeCents: 40818503,
    });
    expect(outcome.estimatedTotalCents).toBe(40818503);
  });

  it('T7: as 15 sorteadas trocando 1 por 7 → 14 acertos (2ª faixa)', () => {
    const bet = draw3826()
      .numbers.map((n) => (n === 1 ? 7 : n))
      .sort((a, b) => a - b);
    const outcome = checkBet({ numbers: bet }, draw3826());
    expect(outcome.hits).toBe(14);
    expect(outcome.wins[1]).toEqual({
      tier: 2,
      kind: 'hits',
      hits: 14,
      label: '14 acertos',
      count: 1,
      unitPrizeCents: 103324,
    });
    expect(outcome.wins[0]?.count).toBe(0);
  });

  it('T8 (CORRIGIDO, docs/00 §12): 15 dezenas = 11 sorteadas + 4 não sorteadas → 11 acertos, 5ª faixa', () => {
    // As 11 sorteadas do docs/07 §14 + [4,6,7,10] não sorteadas:
    const bet = {
      numbers: [1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 4, 6, 7, 10].sort((a, b) => a - b),
    };
    expect(bet.numbers).toHaveLength(15);
    const outcome = checkBet(bet, draw3826());
    expect(outcome.hits).toBe(11);
    expect(outcome.wins[4]).toEqual({
      tier: 5,
      kind: 'hits',
      hits: 11,
      label: '11 acertos',
      count: 1,
      unitPrizeCents: 700,
    });
    expect(outcome.wins.slice(0, 4).every((w) => w.count === 0)).toBe(true);
  });

  it('10 acertos não premia (todas as faixas com count 0)', () => {
    const outcome = checkBet(betWith(draw3826().numbers.slice(0, 10), 5), draw3826());
    expect(outcome.hits).toBe(10);
    expect(outcome.wins.every((w) => w.count === 0)).toBe(true);
    expect(outcome.estimatedTotalCents).toBe(0);
  });

  it('concurso parcial (D9): contagem segue, prêmio null', () => {
    const parcial = draw3826({ status: 'parcial', prizes: [], accumulated: true });
    const outcome = checkBet({ numbers: draw3826().numbers }, parcial);
    expect(outcome.prizeStatus).toBe('em-apuracao');
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 15,
      label: '15 acertos',
      count: 1,
      unitPrizeCents: null,
    });
    expect(outcome.estimatedTotalCents).toBeNull();
  });
});

describe('check — oráculo do docs/12 §2.9 (lotofacil)', () => {
  it('n=16, k=15 → games 16; 15:1 · 14:15 · demais 0', () => {
    const outcome = checkBet(betWith(draw3826().numbers, 1), draw3826());
    expect(outcome.games).toBe(16);
    expect(outcome.hits).toBe(15);
    expect(outcome.wins.map((w) => w.count)).toEqual([1, 15, 0, 0, 0]);
  });

  it('n=20, k=15 → games 15.504; 15:1 · 14:75 · 13:1.050 · 12:4.550 · 11:6.825', () => {
    const outcome = checkBet(betWith(draw3826().numbers, 5), draw3826());
    expect(outcome.games).toBe(15504);
    expect(outcome.hits).toBe(15);
    expect(outcome.wins.map((w) => w.count)).toEqual([1, 75, 1050, 4550, 6825]);
  });

  it('n=20, k=11 → games 15.504; 11:126, demais 0', () => {
    const outcome = checkBet(betWith(draw3826().numbers.slice(0, 11), 9), draw3826());
    expect(outcome.games).toBe(15504);
    expect(outcome.hits).toBe(11);
    expect(outcome.wins.map((w) => w.count)).toEqual([0, 0, 0, 0, 126]);
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo) para n ≤ 17', () => {
  it('fast-check: para toda aposta válida e todo k, analítico = expansão exaustiva', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 15 }), // k = sorteadas presentes (mín. 10: abaixo disso nada premia)
        fc.integer({ min: 15, max: 17 }), // n = dezenas marcadas
        (k, n) => {
          const drawn = draw3826().numbers;
          const bet = betWith(drawn.slice(0, k), n - k);
          expect(bet.numbers).toHaveLength(n);
          const outcome = checkBet(bet, draw3826());
          const oracle = new Map<number, number>([
            [1, 0],
            [2, 0],
            [3, 0],
            [4, 0],
            [5, 0],
          ]);
          for (const game of expandBet(bet, lotofacilRules)) {
            const hits = game.numbers.filter((d) => drawn.includes(d)).length;
            if (hits >= 11) {
              const tier = 16 - hits;
              oracle.set(tier, (oracle.get(tier) ?? 0) + 1);
            }
          }
          outcome.wins.forEach((w) => {
            expect(oracle.get(w.tier)).toBe(w.count);
          });
          expect(expandBet(bet, lotofacilRules).length).toBe(outcome.games);
          expect(outcome.hits).toBe(k);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('pureza e falha fechada', () => {
  it('check lança RangeError em aposta inválida e não muta as entradas', () => {
    expect(() => checkBet(betWith(draw3826().numbers.slice(0, 10), 4), draw3826())).toThrow(
      RangeError,
    );
    const bet: Bet = { numbers: [25, 1, 10, 5, 3, 20, 2, 19, 9, 8, 24, 13, 12, 22, 15] };
    const draw = draw3826();
    const betNumbers = [...bet.numbers];
    const drawNumbers = [...draw.numbers];
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(bet.numbers).toEqual(betNumbers);
    expect(draw.numbers).toEqual(drawNumbers);
  });

  it('F5: concurso especial 3780 (Independência 2026) confere normalmente e NÃO acumula', () => {
    const especial: Draw = {
      ...draw3826(),
      contest: 3780,
      drawDate: '2026-09-15',
      special: true,
      accumulated: false,
      numbers: [1, 2, 3, 4, 5, 6, 7, 12, 15, 16, 17, 19, 21, 22, 23],
      prizes: [
        { tier: 1, description: '15 acertos', winners: 72, prizeCents: 448857900 },
        { tier: 2, description: '14 acertos', winners: 8978, prizeCents: 276274 },
        { tier: 3, description: '13 acertos', winners: 290866, prizeCents: 1750 },
        { tier: 4, description: '12 acertos', winners: 3465636, prizeCents: 700 },
        { tier: 5, description: '11 acertos', winners: 19323208, prizeCents: 350 },
      ],
      source: {
        kind: 'caixa-oficial',
        url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil/3780',
        fetchedAt: '2026-11-13T13:03:50-03:00',
        verifiedOfficial: true,
      },
    };
    const outcome = checkBet({ numbers: especial.numbers }, especial);
    expect(outcome.hits).toBe(15);
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 15,
      label: '15 acertos',
      count: 1,
      unitPrizeCents: 448857900,
    });
  });
});
