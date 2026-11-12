/**
 * Testes das regras da Mega-Sena contra o concurso REAL 3084 (10/11/2026,
 * servicebus2, docs/01 §1): dezenas 06 14 22 30 31 37; rateio oficial
 * 1/29/2.264 ganhadores e R$ 3.287.949,91 / 28.344,40 / 518,66
 * (= 328794991 / 2834440 / 51866 centavos, D27).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw, PrizeTier } from '../../core/types';
import { megaSenaRules, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Rateio oficial do concurso 3084 (valores reais, docs/01 §1). */
const PRIZES_3084: PrizeTier[] = [
  { tier: 1, description: '6 acertos', winners: 1, prizeCents: 328794991 },
  { tier: 2, description: '5 acertos', winners: 29, prizeCents: 2834440 },
  { tier: 3, description: '4 acertos', winners: 2264, prizeCents: 51866 },
];

/** Concurso 3084, completo e verificado (fixture real, docs/09 §7). */
function draw3084(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'megasena',
    contest: 3084,
    drawDate: '2026-11-10',
    special: false,
    numbers: [6, 14, 22, 30, 31, 37],
    extra: null,
    prizes: PRIZES_3084,
    accumulated: false,
    nextContest: 3085,
    nextDrawDate: '2026-11-12',
    status: 'completo',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/3084',
      fetchedAt: '2026-11-12T22:41:07-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/** Aposta sintética com `hits` dezenas do concurso 3084 + extras NÃO sorteadas. */
function betWith(hits: number[], extraCount: number): Bet {
  const drawn = new Set(draw3084().numbers);
  const extras: number[] = [];
  for (let n = 1; extras.length < extraCount && n <= 60; n++) {
    if (!drawn.has(n) && !hits.includes(n)) {
      extras.push(n);
    }
  }
  const numbers = [...hits, ...extras].sort((a, b) => a - b);
  return { numbers };
}

describe('validate — todos os erros, mensagens pt-BR (docs/09 §5.1/T28)', () => {
  it('aposta válida de 6 e de 20 dezenas', () => {
    expect(validateBet({ numbers: [6, 14, 22, 30, 31, 37] })).toEqual({ valid: true });
    expect(validateBet(betWith([6, 14, 22, 30, 31, 37], 14))).toEqual({ valid: true });
  });

  it('dezena fora da faixa: 61 e 0', () => {
    const v = validateBet({ numbers: [6, 14, 22, 30, 31, 61] });
    expect(v.valid).toBe(false);
    if (!v.valid)
      expect(v.errors).toContainEqual(
        expect.objectContaining({ message: expect.stringContaining('61') }),
      );
    const v2 = validateBet({ numbers: [0, 14, 22, 30, 31, 37] });
    if (!v2.valid) {
      expect(v2.errors.some((e) => e.message.includes('0 '))).toBe(true);
    }
  });

  it('dezena repetida cita a dezena', () => {
    const v = validateBet({ numbers: [6, 6, 22, 30, 31, 37] });
    expect(v.valid).toBe(false);
    if (!v.valid) {
      expect(v.errors.some((e) => e.message.includes('6 está repetida'))).toBe(true);
    }
  });

  it('menos de 6 e mais de 20 dezenas', () => {
    const v5 = validateBet({ numbers: [6, 14, 22, 30, 31] });
    if (!v5.valid) expect(v5.errors.some((e) => e.message.includes('pelo menos 6'))).toBe(true);
    const v21 = validateBet(betWith([6, 14, 22, 30, 31, 37], 15));
    if (!v21.valid) expect(v21.errors.some((e) => e.message.includes('no máximo 20'))).toBe(true);
  });

  it('dezena não inteira é reportada', () => {
    const v = validateBet({ numbers: [6, 14, 22, 30, 31, 37.5] });
    expect(v.valid).toBe(false);
    if (!v.valid) expect(v.errors.some((e) => e.message.includes('inteiro'))).toBe(true);
  });

  it('devolve TODOS os erros de uma vez (não só o primeiro)', () => {
    const v = validateBet({ numbers: [6, 6, 0, 30, 31] });
    expect(v.valid).toBe(false);
    if (!v.valid) {
      // repetida + fora da faixa + quantidade (3 dezenas)
      expect(v.errors.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('check — tabela do docs/09 §5.3 contra o sorteio real 3084', () => {
  // [n, k, games, sena, quina, quadra] — tabela do adm-eng (§5.3)
  const TABLE: Array<[number, number, number, number, number, number]> = [
    [6, 6, 1, 1, 0, 0],
    [6, 5, 1, 0, 1, 0],
    [6, 4, 1, 0, 0, 1],
    [6, 3, 1, 0, 0, 0],
    [7, 6, 7, 1, 6, 0],
    [7, 5, 7, 0, 2, 5],
    [7, 4, 7, 0, 0, 3],
    [8, 6, 28, 1, 12, 15],
    [8, 5, 28, 0, 3, 15],
    [8, 4, 28, 0, 0, 6],
    [15, 6, 5005, 1, 54, 540],
    [15, 5, 5005, 0, 10, 225],
    [15, 4, 5005, 0, 0, 55],
    [20, 6, 38760, 1, 84, 1365],
    [20, 5, 38760, 0, 15, 525],
    [20, 4, 38760, 0, 0, 120],
    [20, 3, 38760, 0, 0, 0],
  ];

  for (const [n, k, games, sena, quina, quadra] of TABLE) {
    it(`n=${n}, k=${k} → games=${games}, ${sena}/${quina}/${quadra}`, () => {
      const bet = betWith(draw3084().numbers.slice(0, k), n - k);
      expect(bet.numbers).toHaveLength(n);
      const outcome = checkBet(bet, draw3084());
      expect(outcome.games).toBe(games);
      expect(outcome.hits).toBe(k);
      expect(outcome.wins).toEqual([
        { tier: 1, kind: 'hits', hits: 6, label: 'Sena', count: sena, unitPrizeCents: 328794991 },
        { tier: 2, kind: 'hits', hits: 5, label: 'Quina', count: quina, unitPrizeCents: 2834440 },
        { tier: 3, kind: 'hits', hits: 4, label: 'Quadra', count: quadra, unitPrizeCents: 51866 },
      ]);
      expect(outcome.prizeStatus).toBe('oficial');
      expect(outcome.estimatedTotalCents).toBe(sena * 328794991 + quina * 2834440 + quadra * 51866);
    });
  }

  it('matchedNumbers são as dezenas acertadas, em ordem crescente', () => {
    const outcome = checkBet({ numbers: [37, 6, 40, 14, 22, 50] }, draw3084());
    expect(outcome.matchedNumbers).toEqual([6, 14, 22, 37]);
    expect(outcome.hits).toBe(4);
  });

  it('não premiado: todas as faixas com count 0', () => {
    const outcome = checkBet({ numbers: [1, 2, 3, 4, 5, 6] }, draw3084());
    expect(outcome.hits).toBe(1);
    expect(outcome.wins.every((w) => w.count === 0)).toBe(true);
    expect(outcome.estimatedTotalCents).toBe(0);
  });

  it('sena acumulada (winners = 0): unitPrizeCents = 0 oficial, sem estimativa inventada', () => {
    const acumulada = draw3084({
      accumulated: true,
      prizes: [
        { tier: 1, description: '6 acertos', winners: 0, prizeCents: 0 },
        PRIZES_3084[1] as PrizeTier,
        PRIZES_3084[2] as PrizeTier,
      ],
    });
    const outcome = checkBet({ numbers: [6, 14, 22, 30, 31, 37] }, acumulada);
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 6,
      label: 'Sena',
      count: 1,
      unitPrizeCents: 0,
    });
    expect(outcome.estimatedTotalCents).toBe(0);
  });
});

describe('check — concurso parcial (D9)', () => {
  it('prizeStatus em-apuracao, unitPrizeCents null, estimatedTotalCents null; contagem segue', () => {
    const parcial = draw3084({
      status: 'parcial',
      prizes: [],
      accumulated: true,
    });
    const outcome = checkBet(betWith([6, 14, 22, 30, 31, 37], 1), parcial);
    expect(outcome.prizeStatus).toBe('em-apuracao');
    expect(outcome.wins).toEqual([
      { tier: 1, kind: 'hits', hits: 6, label: 'Sena', count: 1, unitPrizeCents: null },
      { tier: 2, kind: 'hits', hits: 5, label: 'Quina', count: 6, unitPrizeCents: null },
      { tier: 3, kind: 'hits', hits: 4, label: 'Quadra', count: 0, unitPrizeCents: null },
    ]);
    expect(outcome.estimatedTotalCents).toBeNull();
  });
});

describe('check — falha fechada e pureza', () => {
  it('aposta inválida lança RangeError (UI só chama check após validate)', () => {
    expect(() => checkBet({ numbers: [6, 14, 22, 30, 31] }, draw3084())).toThrow(RangeError);
    expect(() => checkBet({ numbers: [6, 14, 22, 30, 31, 61] }, draw3084())).toThrow(RangeError);
  });

  it('não muta a entrada e é determinística', () => {
    const bet: Bet = { numbers: [37, 6, 40, 14, 22, 30] };
    const draw = draw3084();
    const betNumbers = [...bet.numbers];
    const drawNumbers = [...draw.numbers];
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(bet.numbers).toEqual(betNumbers);
    expect(draw.numbers).toEqual(drawNumbers);
    // matchedNumbers em ordem crescente, ainda que a aposta esteja desordenada
    expect(a.matchedNumbers).toEqual([...a.matchedNumbers].sort((x, y) => x - y));
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo) para n ≤ 12', () => {
  it('fast-check: para toda aposta válida (n ≤ 12) e todo k, analítico = expansão exaustiva', () => {
    // Oracle: para cada jogo simples expandido, contabiliza faixas; deve
    // coincidir com o cálculo analítico de check() para QUALQUER aposta.
    fc.assert(
      fc.property(
        fc.nat(6), // k = nº de dezenas sorteadas presentes (0..6)
        fc.integer({ min: 6, max: 12 }), // n = dezenas marcadas
        (k, n) => {
          const drawn = draw3084().numbers;
          const bet = betWith(drawn.slice(0, k), n - k);
          expect(bet.numbers).toHaveLength(n);
          const outcome = checkBet(bet, draw3084());
          const oracle = { 1: 0, 2: 0, 3: 0 } as Record<number, number>;
          for (const game of expandBet(bet, megaSenaRules)) {
            const hits = game.numbers.filter((d) => drawn.includes(d)).length;
            if (hits >= 4) {
              const tier = 7 - hits;
              oracle[tier] = (oracle[tier] as number) + 1;
            }
          }
          expect(oracle[1]).toBe(outcome.wins[0]?.count);
          expect(oracle[2]).toBe(outcome.wins[1]?.count);
          expect(oracle[3]).toBe(outcome.wins[2]?.count);
          expect(expandBet(bet, megaSenaRules).length).toBe(outcome.games);
          // hits ≤ min(n, 6) (docs/09 §7) e, nesta construção, exatamente k:
          expect(outcome.hits).toBe(k);
        },
      ),
      { numRuns: 200 },
    );
  });
});
