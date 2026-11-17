/**
 * Testes das regras da Dia de Sorte (docs/07 §8, docs/12 §2.2/§2.7/§2.9).
 *
 * Concurso REAL do docs/07 §14 (T18/T19): 1344 (10/11/2026) — dezenas
 * `1 4 8 12 23 25 26` e mês sorteado `Março` (id 3, D15; rótulo observado no
 * payload real e mapeável por `months.ts`). Como o `tier` é PROVISÓRIO
 * (P16, docs/12 §2.2), os testes de conferência usam concursos `parcial`
 * montados com as dezenas reais — nada de prêmio inventado (D20).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw } from '../../core/types';
import { diaDeSorteRules, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Dezenas REAIS do concurso 1344 (docs/07 §14): sorteio de 7. */
const DEZENAS_1344: number[] = [1, 4, 8, 12, 23, 25, 26];

/** Concurso 1344 em `parcial` (rateio não publicado; tier não importa). */
function draw1344(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'diadesorte',
    contest: 1344,
    drawDate: '2026-11-10',
    special: false,
    numbers: [...DEZENAS_1344],
    extra: { kind: 'month', id: 3, label: 'Março' },
    prizes: [],
    accumulated: false,
    nextContest: 1345,
    status: 'parcial',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/diadesorte/1344',
      fetchedAt: '2026-11-17T10:00:00-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/** Aposta de `n` dezenas: as `hits` primeiras sorteadas do 1344 + extras
 * NÃO sorteadas (universo 1–31; o sorteio tem 7) + Mês da Sorte. */
function betWith(hits: number[], extraCount: number, month = 3): Bet {
  const drawn = new Set(DEZENAS_1344);
  const extras: number[] = [];
  for (let n = 2; extras.length < extraCount && n <= 31; n++) {
    if (!drawn.has(n) && !hits.includes(n)) {
      extras.push(n);
    }
  }
  return { numbers: [...hits, ...extras].sort((a, b) => a - b), extra: month };
}

describe('validate — erros pt-BR (docs/12 §2.7)', () => {
  it('apostas válidas de 7 e de 15 dezenas + 1 mês', () => {
    expect(validateBet(betWith(DEZENAS_1344, 0))).toEqual({ valid: true });
    expect(validateBet(betWith(DEZENAS_1344, 8))).toEqual({ valid: true });
  });

  it('6 dezenas é INVÁLIDA (pickMin 7) e 16 é inválida (pickMax 15)', () => {
    const v6 = validateBet(betWith(DEZENAS_1344.slice(0, 5), 1));
    expect(v6.valid).toBe(false);
    if (!v6.valid) {
      expect(v6.errors.some((e) => e.message.includes('pelo menos 7'))).toBe(true);
    }
    const v16 = validateBet(betWith(DEZENAS_1344, 9));
    expect(v16.valid).toBe(false);
    if (!v16.valid) {
      expect(v16.errors.some((e) => e.message.includes('no máximo 15'))).toBe(true);
    }
  });

  it('Mês da Sorte OBRIGATÓRIO e dentro de 1–12 (D15)', () => {
    const semMes = validateBet({ numbers: betWith(DEZENAS_1344, 0).numbers });
    expect(semMes.valid).toBe(false);
    if (!semMes.valid) {
      expect(semMes.errors.some((e) => e.message.includes('Mês da Sorte'))).toBe(true);
    }
    const zero = validateBet({ ...betWith(DEZENAS_1344, 0), extra: 0 });
    expect(zero.valid).toBe(false);
    const treze = validateBet({ ...betWith(DEZENAS_1344, 0), extra: 13 });
    expect(treze.valid).toBe(false);
    if (!treze.valid) {
      expect(treze.errors.some((e) => e.message.includes('número entre 1 e 12'))).toBe(true);
    }
  });

  it('dezena fora do universo (0 e 32) e duplicada são erros; trevos também', () => {
    const v0 = validateBet(betWith([0], 6));
    expect(v0.valid).toBe(false);
    if (!v0.valid) expect(v0.errors.some((e) => e.message.includes('00'))).toBe(true);
    const v32 = validateBet(betWith([32], 6));
    expect(v32.valid).toBe(false);
    if (!v32.valid) expect(v32.errors.some((e) => e.message.includes('32'))).toBe(true);
    const dup = validateBet({ ...betWith([...DEZENAS_1344.slice(0, 6), 1], 1) });
    expect(dup.valid).toBe(false);
    if (!dup.valid) expect(dup.errors.some((e) => e.message.includes('repetida'))).toBe(true);
    const trevos = validateBet({ ...betWith(DEZENAS_1344, 0), trevos: [1, 2] });
    expect(trevos.valid).toBe(false);
    if (!trevos.valid) expect(trevos.errors.some((e) => e.field === 'trevos')).toBe(true);
  });
});

describe('check — casos T18 e T19 contra o sorteio REAL 1344 (docs/07 §14)', () => {
  it('T18: 7 acertos + Mês da Sorte → 2 prêmios na mesma aposta', () => {
    const outcome = checkBet(betWith(DEZENAS_1344, 0), draw1344());
    expect(outcome.hits).toBe(7);
    expect(outcome.matchedNumbers).toEqual(DEZENAS_1344);
    expect(outcome.games).toBe(1); // C(7,7)
    expect(outcome.hitExtra).toBe(true);
    expect(outcome.wins.find((w) => w.kind === 'hits' && w.tier === 1)).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 7,
      label: '7 acertos',
      count: 1,
      unitPrizeCents: null, // parcial (D9)
    });
    expect(outcome.wins.find((w) => w.kind === 'extra')).toEqual({
      tier: 5, // tier PROVISÓRIO (P16)
      kind: 'extra',
      hits: null,
      label: 'Mês da Sorte',
      count: 1, // games = 1
      unitPrizeCents: null,
    });
  });

  it('T19: 6 acertos + Mês da Sorte → 2 prêmios (faixa de 6 + mês)', () => {
    const bet = { numbers: [1, 4, 8, 12, 23, 25, 27], extra: 3 }; // 27 não sorteada
    const outcome = checkBet(bet, draw1344());
    expect(outcome.hits).toBe(6);
    expect(outcome.hitExtra).toBe(true);
    expect(outcome.wins.find((w) => w.kind === 'hits' && w.tier === 2)?.count).toBe(1);
    expect(outcome.wins.find((w) => w.kind === 'extra')?.count).toBe(1);
  });

  it('mês ERRADO: 6 acertos premiam a faixa, mas a faixa extra vale 0', () => {
    const outcome = checkBet({ ...betWith(DEZENAS_1344.slice(0, 6), 1), extra: 7 }, draw1344());
    expect(outcome.hits).toBe(6);
    expect(outcome.hitExtra).toBe(false);
    expect(outcome.wins.find((w) => w.kind === 'hits' && w.tier === 2)?.count).toBe(1);
    expect(outcome.wins.find((w) => w.kind === 'extra')?.count).toBe(0);
  });

  it('4 acertos premia a menor faixa; 3 acertos não premia nada (só k ≥ 4)', () => {
    const quadra = checkBet(betWith(DEZENAS_1344.slice(0, 4), 3), draw1344());
    expect(quadra.hits).toBe(4);
    expect(quadra.wins.find((w) => w.kind === 'hits' && w.tier === 4)?.count).toBe(1);
    const nada = checkBet(betWith(DEZENAS_1344.slice(0, 3), 4), draw1344());
    expect(nada.hits).toBe(3);
    expect(nada.wins.filter((w) => w.kind === 'hits').every((w) => w.count === 0)).toBe(true);
  });

  it('concurso sem mês sorteado (extra null) → hitExtra false, sem erro', () => {
    const semMes = draw1344({ extra: null });
    const outcome = checkBet(betWith(DEZENAS_1344, 0), semMes);
    expect(outcome.hitExtra).toBe(false);
    expect(outcome.wins.find((w) => w.kind === 'extra')?.count).toBe(0);
  });
});

describe('check — oráculo do docs/12 §2.9 (diadesorte)', () => {
  it('n=9, k=7 + mês → games 36; 7:1 · 6:14 · 5:21 · 4:0; mês: 36', () => {
    const outcome = checkBet(betWith(DEZENAS_1344, 2), draw1344());
    expect(outcome.games).toBe(36); // C(9,7)
    expect(outcome.wins.filter((w) => w.kind === 'hits').map((w) => w.count)).toEqual([
      1, 14, 21, 0,
    ]);
    expect(outcome.wins.find((w) => w.kind === 'extra')?.count).toBe(36); // D33
    expect(outcome.hitExtra).toBe(true);
  });

  it('n=15, k=7 → games 6.435; 7:1 · 6:56 · 5:588 · 4:1.960', () => {
    const outcome = checkBet(betWith(DEZENAS_1344, 8), draw1344());
    expect(outcome.games).toBe(6435);
    expect(outcome.wins.filter((w) => w.kind === 'hits').map((w) => w.count)).toEqual([
      1, 56, 588, 1960,
    ]);
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo) para n ≤ 12', () => {
  it('fast-check: para toda aposta válida e todo k, analítico = expansão exaustiva (dezenas + mês)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 7 }), // k = sorteadas presentes
        fc.integer({ min: 7, max: 12 }), // n = dezenas marcadas
        fc.integer({ min: 1, max: 12 }), // mês da aposta
        (k, n, mes) => {
          const bet = betWith(DEZENAS_1344.slice(0, k), n - k, mes);
          expect(bet.numbers).toHaveLength(n);
          const draw = draw1344();
          const outcome = checkBet(bet, draw);
          const acertaMes = mes === 3;
          const oracle = new Map<number, number>([
            [1, 0],
            [2, 0],
            [3, 0],
            [4, 0],
          ]);
          const games = expandBet(bet, diaDeSorteRules);
          expect(games).toHaveLength(outcome.games);
          for (const game of games) {
            const hits = game.numbers.filter((x) => DEZENAS_1344.includes(x)).length;
            if (hits >= 4) {
              const tier = 8 - hits; // provisório (P16): 7→1, 6→2, 5→3, 4→4
              oracle.set(tier, (oracle.get(tier) ?? 0) + 1);
            }
          }
          outcome.wins.forEach((w) => {
            if (w.kind === 'hits') {
              expect(oracle.get(w.tier)).toBe(w.count);
            } else {
              // D33: o mês acertado rende `games` prêmios (cada jogo leva o mês).
              expect(w.count).toBe(acertaMes ? outcome.games : 0);
            }
          });
          expect(outcome.hits).toBe(k);
          expect(outcome.hitExtra).toBe(acertaMes);
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('pureza e falha fechada', () => {
  it('check lança RangeError em aposta inválida e não muta as entradas', () => {
    // 6 dezenas < pickMin 7 → inválida → falha fechada do motor.
    expect(() => checkBet(betWith(DEZENAS_1344.slice(0, 6), 0), draw1344())).toThrow(RangeError);
    const bet = betWith(DEZENAS_1344, 0);
    const snapshot = JSON.stringify(bet);
    const draw = draw1344();
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(JSON.stringify(bet)).toBe(snapshot);
  });

  it('configuração: preço R$ 2,50, faixas 7–4 + Mês, extra month 1–12 (docs/07 §8)', () => {
    expect(diaDeSorteRules.price.value).toBe(250);
    expect(diaDeSorteRules.pick).toEqual({ min: 7, max: 15 });
    expect(diaDeSorteRules.universe).toEqual({ min: 1, max: 31 });
    expect(diaDeSorteRules.drawSize).toBe(7);
    expect(diaDeSorteRules.extra).toEqual({
      kind: 'month',
      min: 1,
      max: 1,
      universe: { min: 1, max: 12 },
    });
    expect(
      diaDeSorteRules.prizeTiers
        .filter((t) => t.kind === 'hits')
        .map((t) => (t.kind === 'hits' ? t.hits : null)),
    ).toEqual([7, 6, 5, 4]);
  });
});
