/**
 * Testes das regras da Lotomania contra o concurso REAL 2997 (09/11/2026,
 * ACUMULADO — 0 ganhadores em 20 acertos e no zerado, fixture F1). P14/P16:
 * 7 faixas (20/19/18/17/16/15/0), tiers 1–7 confirmados pelo rateio real.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw, PrizeTier } from '../../core/types';
import { lotomaniaRules, mirrorBet, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Rateio oficial do concurso 2997 (fixture F1, ACUMULADO: faixas 1 e 7 zeradas). */
const PRIZES_2997: PrizeTier[] = [
  { tier: 1, description: '20 acertos', winners: 0, prizeCents: 0 },
  { tier: 2, description: '19 acertos', winners: 2, prizeCents: 12789547 },
  { tier: 3, description: '18 acertos', winners: 58, prizeCents: 275637 },
  { tier: 4, description: '17 acertos', winners: 595, prizeCents: 26868 },
  { tier: 5, description: '16 acertos', winners: 3533, prizeCents: 4525 },
  { tier: 6, description: '15 acertos', winners: 14866, prizeCents: 1075 },
  { tier: 7, description: '0 acertos', winners: 0, prizeCents: 0 },
];

/** Sorteadas do 2997 (fixture real, docs/07 §14). */
const DRAWN_2997 = [3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 76, 78, 79, 81, 82, 98];

/** Concurso 2997, completo e verificado (fixture real). */
function draw2997(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'lotomania',
    contest: 2997,
    drawDate: '2026-11-09',
    special: false,
    numbers: DRAWN_2997,
    extra: null,
    prizes: PRIZES_2997,
    accumulated: true,
    nextContest: 2998,
    status: 'completo',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotomania/2997',
      fetchedAt: '2026-11-13T12:58:39-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/** Aposta da Lotomania com as `k` primeiras sorteadas + extras NÃO sorteadas. */
function betWith2997(k: number): Bet {
  const drawn = new Set(DRAWN_2997);
  const numbers: number[] = [...DRAWN_2997.slice(0, k)];
  for (let n = 0; numbers.length < 50 && n <= 99; n++) {
    if (!drawn.has(n)) {
      numbers.push(n);
    }
  }
  return { numbers: numbers.sort((a, b) => a - b) };
}

describe('validate — erros pt-BR (docs/12 §2.5; D13 "00" = 0)', () => {
  it('aposta fixa de 50 dezenas é válida; 0 é dezena VÁLIDA (universo 0–99)', () => {
    const bet = betWith2997(20);
    expect(bet.numbers).toHaveLength(50);
    expect(validateBet(bet)).toEqual({ valid: true });
    // 0 marcado (o "00" do bilhete): válido na Lotomania (D13).
    const comZero = { numbers: [0, ...bet.numbers.slice(1, 50)].sort((a, b) => a - b) };
    expect(comZero.numbers).toHaveLength(50);
    expect(validateBet(comZero)).toEqual({ valid: true });
  });

  it('49 dezenas e 51 dezenas são inválidas (pick 50–50, "marque exatamente 50")', () => {
    const v49 = validateBet({ numbers: betWith2997(0).numbers.slice(0, 49) });
    expect(v49.valid).toBe(false);
    if (!v49.valid) {
      expect(v49.errors.some((e) => e.message.includes('marque exatamente 50'))).toBe(true);
    }
    const v51 = validateBet({
      numbers: [100, ...betWith2997(0).numbers.slice(0, 50)].sort((a, b) => a - b),
    });
    expect(v51.valid).toBe(false);
    if (!v51.valid) {
      expect(
        v51.errors.some((e) => e.message.includes('no máximo 50') || e.message.includes('100')),
      ).toBe(true);
    }
  });

  it('dezena fora do universo (100) e duplicada são erros; trevos/extra também', () => {
    const base = betWith2997(0).numbers.slice(0, 49); // 49 dezenas válidas
    const v100 = validateBet({ numbers: [100, ...base].sort((a, b) => a - b) });
    expect(v100.valid).toBe(false);
    if (!v100.valid) expect(v100.errors.some((e) => e.message.includes('100'))).toBe(true);
    const dup = validateBet({
      numbers: [...betWith2997(50).numbers.slice(1, 50), 3].sort((a, b) => a - b),
    });
    expect(dup.valid).toBe(false);
    if (!dup.valid) expect(dup.errors.some((e) => e.message.includes('repetida'))).toBe(true);
    const trevos = validateBet({ numbers: betWith2997(0).numbers, trevos: [1, 2] });
    expect(trevos.valid).toBe(false);
    const extra = validateBet({ numbers: betWith2997(0).numbers, extra: 1 });
    expect(extra.valid).toBe(false);
  });
});

describe('check — casos T12–T13 contra o sorteio REAL 2997 (docs/00 §12 corrigidos)', () => {
  it('T12: as 20 sorteadas + 30 não sorteadas → 20 acertos, 1ª faixa (acumulada: prêmio 0)', () => {
    const bet = {
      numbers: [
        ...DRAWN_2997,
        0,
        1,
        2,
        4,
        5,
        6,
        7,
        8,
        12,
        14,
        15,
        16,
        18,
        19,
        20,
        22,
        23,
        24,
        25,
        26,
        27,
        28,
        29,
        31,
        32,
        33,
        36,
        37,
        38,
        40,
      ].sort((a, b) => a - b),
    };
    expect(bet.numbers).toHaveLength(50);
    const outcome = checkBet(bet, draw2997());
    expect(outcome.hits).toBe(20);
    expect(outcome.games).toBe(1);
    expect(outcome.wins[0]).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 20,
      label: '20 acertos',
      count: 1,
      unitPrizeCents: 0, // acumulada: valor oficial 0 (D9/D20)
    });
    expect(outcome.estimatedTotalCents).toBe(0);
  });

  it('T13 (CORRIGIDO, docs/00 §12): 50 das 80 NÃO sorteadas (lista explícita) → 0 acertos, faixa 7', () => {
    // Lista FIXADA do docs/07 §14: 50 das 80 dezenas não sorteadas do 2997.
    const bet = {
      numbers: [
        0, 1, 2, 4, 5, 6, 7, 8, 12, 14, 15, 16, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32,
        33, 36, 37, 38, 40, 41, 42, 43, 44, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
        60, 61,
      ].sort((a, b) => a - b),
    };
    expect(bet.numbers).toHaveLength(50);
    // Nenhuma da lista está entre as sorteadas (garantia do caso de teste):
    expect(bet.numbers.filter((n) => DRAWN_2997.includes(n))).toEqual([]);
    const outcome = checkBet(bet, draw2997());
    expect(outcome.hits).toBe(0);
    expect(outcome.games).toBe(1);
    expect(outcome.wins[6]).toEqual({
      tier: 7,
      kind: 'hits',
      hits: 0,
      label: '0 acertos',
      count: 1,
      unitPrizeCents: 0, // 2997 acumulado: 0 ganhadores no zerado também
    });
    expect(outcome.wins.slice(0, 6).every((w) => w.count === 0)).toBe(true);
    expect(outcome.estimatedTotalCents).toBe(0);
  });

  it('faixas intermediárias: 19 acertos premia a 2ª faixa (2 ganhadores reais)', () => {
    const bet = betWith2997(19);
    const outcome = checkBet(bet, draw2997());
    expect(outcome.hits).toBe(19);
    expect(outcome.wins[1]).toEqual({
      tier: 2,
      kind: 'hits',
      hits: 19,
      label: '19 acertos',
      count: 1,
      unitPrizeCents: 12789547,
    });
    expect(outcome.wins.filter((_, i) => i !== 1).every((w) => w.count === 0)).toBe(true);
    expect(outcome.estimatedTotalCents).toBe(12789547);
  });

  it('k entre 1 e 14 NÃO premia nenhuma faixa (docs/12 §2.9)', () => {
    const outcome = checkBet(betWith2997(14), draw2997());
    expect(outcome.hits).toBe(14);
    expect(outcome.games).toBe(1);
    expect(outcome.wins.every((w) => w.count === 0)).toBe(true);
    expect(outcome.estimatedTotalCents).toBe(0);
  });

  it('concurso parcial (D9): contagem segue, prêmio null', () => {
    const parcial = draw2997({ status: 'parcial', prizes: [] });
    const outcome = checkBet(betWith2997(20), parcial);
    expect(outcome.prizeStatus).toBe('em-apuracao');
    expect(outcome.wins[0]?.unitPrizeCents).toBeNull();
    expect(outcome.estimatedTotalCents).toBeNull();
  });
});

describe('mirrorBet (docs/07 §5; docs/12 §2.5) — complemento em 0..99', () => {
  it('espelho de T13 (50 não sorteadas) contém as 20 sorteadas → 20 acertos na 1ª faixa', () => {
    const bet = {
      numbers: [
        0, 1, 2, 4, 5, 6, 7, 8, 12, 14, 15, 16, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32,
        33, 36, 37, 38, 40, 41, 42, 43, 44, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
        60, 61,
      ],
    };
    const mirror = mirrorBet(bet);
    expect(mirror.numbers).toHaveLength(50);
    expect(mirror.numbers.every((n) => !bet.numbers.includes(n))).toBe(true);
    expect([...mirror.numbers, ...bet.numbers].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 100 }, (_, i) => i),
    );
    const outcome = checkBet(mirror, draw2997());
    expect(outcome.hits).toBe(20);
    expect(outcome.wins[0]?.count).toBe(1);
  });

  it('espelho de T12 (20 sorteadas marcadas) tem 0 acertos → faixa 7', () => {
    const bet = {
      numbers: [
        ...DRAWN_2997,
        0,
        1,
        2,
        4,
        5,
        6,
        7,
        8,
        12,
        14,
        15,
        16,
        18,
        19,
        20,
        22,
        23,
        24,
        25,
        26,
        27,
        28,
        29,
        31,
        32,
        33,
        36,
        37,
        38,
        40,
      ].sort((a, b) => a - b),
    };
    const mirror = mirrorBet(bet);
    const outcome = checkBet(mirror, draw2997());
    expect(outcome.hits).toBe(0);
    expect(outcome.wins[6]?.count).toBe(1);
  });

  it('mirror(mirror(bet)) = bet; espelho também passa no validate; RangeError em aposta errada', () => {
    const bet = betWith2997(3);
    expect(mirrorBet(mirrorBet(bet))).toEqual({ numbers: [...bet.numbers].sort((a, b) => a - b) });
    expect(validateBet(mirrorBet(bet))).toEqual({ valid: true });
    expect(() => mirrorBet({ numbers: [1, 2, 3] })).toThrow(RangeError);
    expect(() => mirrorBet({ numbers: [0, ...bet.numbers.slice(1, 50)] })).not.toThrow();
    expect(() => mirrorBet({ numbers: [100, ...bet.numbers.slice(1, 50)] })).toThrow(RangeError);
  });
});

describe('check — oráculo do docs/12 §2.9 (lotomania)', () => {
  it('k=0 → games 1; faixa 0 acertos: 1', () => {
    const outcome = checkBet(betWith2997(0), draw2997());
    expect(outcome.games).toBe(1);
    expect(outcome.wins[6]?.count).toBe(1);
  });

  it('k=17 → games 1; 17:1', () => {
    const outcome = checkBet(betWith2997(17), draw2997());
    expect(outcome.games).toBe(1);
    expect(outcome.wins[3]?.count).toBe(1);
    expect(outcome.wins.filter((_, i) => i !== 3).every((w) => w.count === 0)).toBe(true);
  });

  it('k=14 → games 1; nenhuma faixa premia', () => {
    const outcome = checkBet(betWith2997(14), draw2997());
    expect(outcome.games).toBe(1);
    expect(outcome.wins.every((w) => w.count === 0)).toBe(true);
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo) para todo k de 0 a 20', () => {
  it('fast-check: k sorteadas presentes → exatamente a faixa k (ou a 0) premia 1; espelho premia 20−k', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20 }), (k) => {
        const bet = betWith2997(k);
        const outcome = checkBet(bet, draw2997());
        expect(expandBet(bet, lotomaniaRules)).toHaveLength(1); // aposta simples é inteira
        expect(outcome.games).toBe(1);
        expect(outcome.hits).toBe(k);
        const premiadas = outcome.wins.filter((w) => w.count > 0);
        if (k === 0) {
          expect(premiadas).toHaveLength(1);
          expect(premiadas[0]).toMatchObject({ tier: 7, hits: 0, count: 1 });
        } else if (k >= 15) {
          expect(premiadas).toHaveLength(1);
          expect(premiadas[0]).toMatchObject({ tier: 21 - k, hits: k, count: 1 });
        } else {
          expect(premiadas).toHaveLength(0);
        }
        // Aposta-espelho: complemento em 0..99 premia a faixa complementar.
        const mirror = mirrorBet(bet);
        const mirrorOutcome = checkBet(mirror, draw2997());
        expect(mirrorOutcome.hits).toBe(20 - k);
        const premiadasMirror = mirrorOutcome.wins.filter((w) => w.count > 0);
        if (20 - k === 0) {
          expect(premiadasMirror[0]).toMatchObject({ tier: 7, count: 1 });
        } else if (20 - k >= 15) {
          expect(premiadasMirror[0]).toMatchObject({ tier: 21 - (20 - k), count: 1 });
        } else {
          expect(premiadasMirror).toHaveLength(0);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('pureza e falha fechada', () => {
  it('check lança RangeError em aposta inválida e não muta as entradas', () => {
    expect(() => checkBet({ numbers: betWith2997(0).numbers.slice(0, 49) }, draw2997())).toThrow(
      RangeError,
    );
    const bet = betWith2997(3);
    const draw = draw2997();
    const betNumbers = [...bet.numbers];
    const drawNumbers = [...draw.numbers];
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(bet.numbers).toEqual(betNumbers);
    expect(draw.numbers).toEqual(drawNumbers);
    // matchedNumbers em ordem crescente:
    expect(a.matchedNumbers).toEqual([...a.matchedNumbers].sort((x, y) => x - y));
  });
});
