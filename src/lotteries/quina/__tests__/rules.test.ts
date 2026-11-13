/**
 * Testes das regras da Quina contra os concursos REAIS capturados no Ciclo
 * 3.1-A: 7164 (10/11/2026, ACUMULADO — 0 ganhadores na Quina, fixture F1) e
 * 7051 (Quina de São João 2026, 28/06/2026, F5). Rateio oficial (P16:
 * tier = faixa 1–4).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw, PrizeTier } from '../../core/types';
import { quinaRules, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Rateio oficial do concurso 7164 (fixture F1, ACUMULADO: faixa 1 zerada). */
const PRIZES_7164: PrizeTier[] = [
  { tier: 1, description: '5 acertos', winners: 0, prizeCents: 0 },
  { tier: 2, description: '4 acertos', winners: 37, prizeCents: 996884 },
  { tier: 3, description: '3 acertos', winners: 2180, prizeCents: 16113 },
  { tier: 4, description: '2 acertos', winners: 61224, prizeCents: 573 },
];

/** Concurso 7164, completo e verificado (fixture real). */
function draw7164(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'quina',
    contest: 7164,
    drawDate: '2026-11-10',
    special: false,
    numbers: [26, 30, 50, 62, 65],
    extra: null,
    prizes: PRIZES_7164,
    accumulated: true,
    nextContest: 7165,
    status: 'completo',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/quina/7164',
      fetchedAt: '2026-11-13T12:58:33-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/** Aposta com as `k` primeiras sorteadas do 7164 + extras NÃO sorteadas. */
function betWith(hits: number[], extraCount: number): Bet {
  const drawn = new Set(draw7164().numbers);
  const extras: number[] = [];
  for (let n = 1; extras.length < extraCount && n <= 80; n++) {
    if (!drawn.has(n) && !hits.includes(n)) {
      extras.push(n);
    }
  }
  return { numbers: [...hits, ...extras].sort((a, b) => a - b) };
}

describe('validate — erros pt-BR (docs/12 §2.4)', () => {
  it('aposta válida de 5 e de 15 dezenas', () => {
    expect(validateBet({ numbers: draw7164().numbers })).toEqual({ valid: true });
    expect(validateBet(betWith(draw7164().numbers, 10))).toEqual({ valid: true });
  });

  it('T10: 4 dezenas é INVÁLIDA (pickMin 5) e 16 é inválida (pickMax 15)', () => {
    const v4 = validateBet({ numbers: [26, 30, 50, 62] });
    expect(v4.valid).toBe(false);
    if (!v4.valid) {
      expect(v4.errors.some((e) => e.message.includes('pelo menos 5'))).toBe(true);
    }
    const v16 = validateBet(betWith(draw7164().numbers, 11));
    expect(v16.valid).toBe(false);
    if (!v16.valid) {
      expect(v16.errors.some((e) => e.message.includes('no máximo 15'))).toBe(true);
    }
  });

  it('dezena fora do universo (0 e 81) e duplicada são erros; trevos/extra também', () => {
    const v0 = validateBet(betWith([0], 4));
    expect(v0.valid).toBe(false);
    if (!v0.valid) expect(v0.errors.some((e) => e.message.includes('00'))).toBe(true);
    const v81 = validateBet(betWith([81], 4));
    expect(v81.valid).toBe(false);
    if (!v81.valid) expect(v81.errors.some((e) => e.message.includes('81'))).toBe(true);
    const dup = validateBet({ numbers: [...draw7164().numbers.slice(0, 4), 26] });
    expect(dup.valid).toBe(false);
    if (!dup.valid) expect(dup.errors.some((e) => e.message.includes('repetida'))).toBe(true);
    const trevos = validateBet({ numbers: draw7164().numbers, trevos: [1, 2] });
    expect(trevos.valid).toBe(false);
    const extra = validateBet({ numbers: draw7164().numbers, extra: 3 });
    expect(extra.valid).toBe(false);
  });
});

describe('check — casos T9–T11 contra o sorteio REAL 7164 (docs/00 §12 corrigidos)', () => {
  it('T9: as 5 sorteadas → Quina; concurso ACUMULADO (0 ganhadores): prêmio oficial 0', () => {
    const outcome = checkBet({ numbers: draw7164().numbers }, draw7164());
    expect(outcome.hits).toBe(5);
    expect(outcome.games).toBe(1);
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 5,
      label: 'Quina',
      count: 1,
      unitPrizeCents: 0, // acumulada: valor oficial 0, nada inventado (D9/D20)
    });
    expect(outcome.estimatedTotalCents).toBe(0);
  });

  it('T11 (CORRIGIDO, docs/00 §12): múltipla de 6 com 5 acertos → 1 Quina + 5 Quadras', () => {
    const bet = { numbers: [4, 26, 30, 50, 62, 65].sort((a, b) => a - b) };
    const outcome = checkBet(bet, draw7164());
    expect(outcome.games).toBe(6);
    expect(outcome.hits).toBe(5);
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 5,
      label: 'Quina',
      count: 1,
      unitPrizeCents: 0,
    });
    expect(outcome.wins[1]).toEqual({
      tier: 2,
      kind: 'hits',
      hits: 4,
      label: 'Quadra',
      count: 5,
      unitPrizeCents: 996884,
    });
    expect(outcome.wins[2]?.count).toBe(0);
    expect(outcome.wins[3]?.count).toBe(0);
    expect(outcome.estimatedTotalCents).toBe(5 * 996884);
  });

  it('Duque (2 acertos) premia a 4ª faixa; 1 acerto não premia', () => {
    const duque = checkBet(betWith(draw7164().numbers.slice(0, 2), 3), draw7164());
    expect(duque.hits).toBe(2);
    expect(duque.wins[3]).toEqual({
      tier: 4,
      kind: 'hits',
      hits: 2,
      label: 'Duque',
      count: 1,
      unitPrizeCents: 573,
    });
    expect(duque.wins.slice(0, 3).every((w) => w.count === 0)).toBe(true);
    const nada = checkBet(betWith(draw7164().numbers.slice(0, 1), 4), draw7164());
    expect(nada.wins.every((w) => w.count === 0)).toBe(true);
  });

  it('concurso parcial (D9): contagem segue, prêmio null', () => {
    const parcial = draw7164({ status: 'parcial', prizes: [] });
    const outcome = checkBet({ numbers: draw7164().numbers }, parcial);
    expect(outcome.prizeStatus).toBe('em-apuracao');
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 5,
      label: 'Quina',
      count: 1,
      unitPrizeCents: null,
    });
    expect(outcome.estimatedTotalCents).toBeNull();
  });
});

describe('check — F5: Quina de São João 2026 (concurso 7051, especial, não acumula)', () => {
  function draw7051(overrides: Partial<Draw> = {}): Draw {
    return {
      lottery: 'quina',
      contest: 7051,
      drawDate: '2026-06-28',
      special: true, // indicadorConcursoEspecial = 2 (fixture real)
      numbers: [19, 32, 50, 73, 75],
      extra: null,
      prizes: [
        { tier: 1, description: '5 acertos', winners: 9, prizeCents: 2660323333 },
        { tier: 2, description: '4 acertos', winners: 1674, prizeCents: 1223437 },
        { tier: 3, description: '3 acertos', winners: 144198, prizeCents: 13526 },
        { tier: 4, description: '2 acertos', winners: 3654461, prizeCents: 533 },
      ],
      accumulated: false, // especial NÃO acumula (P18, fixture real)
      status: 'completo',
      source: {
        kind: 'caixa-oficial',
        url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/quina/7051',
        fetchedAt: '2026-11-13T13:03:55-03:00',
        verifiedOfficial: true,
      },
      ...overrides,
    };
  }

  it('quina exata no especial: 1 prêmio de R$ 26.603.233,33 (valor oficial do payload)', () => {
    const outcome = checkBet({ numbers: draw7051().numbers }, draw7051());
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 5,
      label: 'Quina',
      count: 1,
      unitPrizeCents: 2660323333,
    });
    expect(outcome.estimatedTotalCents).toBe(2660323333);
  });

  it('quadra no especial: 4 acertos premiam a 2ª faixa normalmente', () => {
    const bet = { numbers: [19, 32, 50, 73, 80] }; // 4 sorteadas do 7051 + 80 (não sorteada)
    const outcome = checkBet(bet, draw7051());
    expect(outcome.hits).toBe(4);
    expect(outcome.wins[1]?.count).toBe(1);
    expect(outcome.wins[1]?.unitPrizeCents).toBe(1223437);
  });
});

describe('check — oráculo do docs/12 §2.9 (quina)', () => {
  it('n=7, k=5 → games 21; 5:1 · 4:10 · 3:10 · 2:0', () => {
    const outcome = checkBet(betWith(draw7164().numbers, 2), draw7164());
    expect(outcome.games).toBe(21);
    expect(outcome.hits).toBe(5);
    expect(outcome.wins.map((w) => w.count)).toEqual([1, 10, 10, 0]);
  });

  it('n=15, k=5 → games 3.003; 5:1 · 4:50 · 3:450 · 2:1.200', () => {
    const outcome = checkBet(betWith(draw7164().numbers, 10), draw7164());
    expect(outcome.games).toBe(3003);
    expect(outcome.hits).toBe(5);
    expect(outcome.wins.map((w) => w.count)).toEqual([1, 50, 450, 1200]);
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo) para n ≤ 10', () => {
  it('fast-check: para toda aposta válida e todo k, analítico = expansão exaustiva', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }), // k = sorteadas presentes
        fc.integer({ min: 5, max: 10 }), // n = dezenas marcadas
        (k, n) => {
          const drawn = draw7164().numbers;
          const bet = betWith(drawn.slice(0, k), n - k);
          expect(bet.numbers).toHaveLength(n);
          const outcome = checkBet(bet, draw7164());
          const oracle = new Map<number, number>([
            [1, 0],
            [2, 0],
            [3, 0],
            [4, 0],
          ]);
          for (const game of expandBet(bet, quinaRules)) {
            const hits = game.numbers.filter((d) => drawn.includes(d)).length;
            if (hits >= 2) {
              const tier = 6 - hits;
              oracle.set(tier, (oracle.get(tier) ?? 0) + 1);
            }
          }
          outcome.wins.forEach((w) => {
            expect(oracle.get(w.tier)).toBe(w.count);
          });
          expect(expandBet(bet, quinaRules).length).toBe(outcome.games);
          expect(outcome.hits).toBe(k);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('pureza e falha fechada', () => {
  it('check lança RangeError em aposta inválida e não muta as entradas', () => {
    expect(() => checkBet({ numbers: [26, 30, 50, 62] }, draw7164())).toThrow(RangeError);
    const bet: Bet = { numbers: [65, 26, 4, 50, 30] };
    const draw = draw7164();
    const betNumbers = [...bet.numbers];
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(bet.numbers).toEqual(betNumbers);
  });
});
