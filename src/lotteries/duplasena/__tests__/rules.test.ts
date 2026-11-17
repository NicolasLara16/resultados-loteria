/**
 * Testes das regras da Dupla Sena (docs/07 §6, docs/12 §2.2/§2.6/§2.9).
 *
 * Concurso REAL do docs/07 §14 (T14/T15): 3030 (09/11/2026) — 1º sorteio
 * `07 08 18 24 31 37` e 2º `15 16 17 21 29 30`. Como o `tier` de cada faixa
 * é PROVISÓRIO (P16, docs/12 §2.2), os testes de conferência usam concursos
 * `parcial` montados com as dezenas reais — nada de prêmio inventado (D20).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw, TierRule } from '../../core/types';
import { duplaSenaRules, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Dezenas REAIS do concurso 3030 (docs/07 §14): 1º e 2º sorteios. */
const D1_3030: number[] = [7, 8, 18, 24, 31, 37];
const D2_3030: number[] = [15, 16, 17, 21, 29, 30];

/** Concurso 3030 em `parcial` (rateio não publicado; tier não importa). */
function draw3030(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'duplasena',
    contest: 3030,
    drawDate: '2026-11-09',
    special: false,
    numbers: [...D1_3030],
    secondNumbers: [...D2_3030],
    extra: null,
    prizes: [],
    accumulated: false,
    nextContest: 3031,
    status: 'parcial',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/duplasena/3030',
      fetchedAt: '2026-11-17T10:00:00-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/**
 * Aposta de `n` dezenas: as `hits` primeiras do 1º sorteio + `extras`
 * dezenas fora do 1º E do 2º (o universo tem 50; 1º ∪ 2º tem até 12).
 */
function betWith(hits: number[], extras: number): Bet {
  const drawn = new Set([...D1_3030, ...D2_3030]);
  const rest: number[] = [];
  for (let n = 1; rest.length < extras && n <= 50; n++) {
    if (!drawn.has(n) && !hits.includes(n)) {
      rest.push(n);
    }
  }
  return { numbers: [...hits, ...rest].sort((a, b) => a - b) };
}

/** Faixa provisória (P16) de `hits` acertos no sorteio `d`: 1–4 (1º) e 5–8 (2º). */
function tierOf(hits: number, draw: 1 | 2): number | null {
  if (hits < 3 || hits > 6) return null;
  return (draw === 1 ? 0 : 4) + (6 - hits) + 1;
}

describe('validate — erros pt-BR (docs/12 §2.6)', () => {
  it('apostas válidas de 6 e de 15 dezenas', () => {
    expect(validateBet({ numbers: D1_3030 })).toEqual({ valid: true });
    expect(validateBet(betWith(D1_3030, 9))).toEqual({ valid: true });
  });

  it('5 dezenas é INVÁLIDA (pickMin 6) e 16 é inválida (pickMax 15)', () => {
    const v5 = validateBet({ numbers: D1_3030.slice(0, 5) });
    expect(v5.valid).toBe(false);
    if (!v5.valid) {
      expect(v5.errors.some((e) => e.message.includes('pelo menos 6'))).toBe(true);
    }
    const v16 = validateBet(betWith(D1_3030, 10));
    expect(v16.valid).toBe(false);
    if (!v16.valid) {
      expect(v16.errors.some((e) => e.message.includes('no máximo 15'))).toBe(true);
    }
  });

  it('dezena fora do universo (0 e 51) e duplicada são erros; trevos/extra também', () => {
    const v0 = validateBet(betWith([0], 5));
    expect(v0.valid).toBe(false);
    if (!v0.valid) expect(v0.errors.some((e) => e.message.includes('00'))).toBe(true);
    const v51 = validateBet(betWith([51], 5));
    expect(v51.valid).toBe(false);
    if (!v51.valid) expect(v51.errors.some((e) => e.message.includes('51'))).toBe(true);
    const dup = validateBet({ numbers: [...D1_3030.slice(0, 5), D1_3030[0]!] });
    expect(dup.valid).toBe(false);
    if (!dup.valid) expect(dup.errors.some((e) => e.message.includes('repetida'))).toBe(true);
    const trevos = validateBet({ numbers: D1_3030, trevos: [1, 2] });
    expect(trevos.valid).toBe(false);
    if (!trevos.valid) expect(trevos.errors.some((e) => e.field === 'trevos')).toBe(true);
    const extra = validateBet({ numbers: D1_3030, extra: 3 });
    expect(extra.valid).toBe(false);
    if (!extra.valid) expect(extra.errors.some((e) => e.field === 'extra')).toBe(true);
  });
});

describe('check — casos T14 e T15 contra o sorteio REAL 3030 (docs/07 §14)', () => {
  it('T14: 1º sorteio completo → 6 acertos no 1º e 0 no 2º (premiado só no 1º)', () => {
    const outcome = checkBet({ numbers: D1_3030 }, draw3030());
    expect(outcome.hits).toBe(6);
    expect(outcome.matchedNumbers).toEqual(D1_3030);
    expect(outcome.perDraw).toEqual([
      { draw: 1, hits: 6, matchedNumbers: D1_3030 },
      { draw: 2, hits: 0, matchedNumbers: [] },
    ]);
    expect(outcome.wins.find((w) => w.tier === 1)?.count).toBe(1); // sena 1º
    expect(
      outcome.wins
        .filter((w) => w.draw === 1)
        .every((w) => (w.tier === 1 ? w.count === 1 : w.count === 0)),
    ).toBe(true);
    expect(outcome.wins.filter((w) => w.draw === 2).every((w) => w.count === 0)).toBe(true);
    expect(outcome.wins).toHaveLength(8); // 4 faixas por sorteio (docs/12 §2.6)
  });

  it('T15: mistura das duas → 1 acerto no 1º e 5 no 2º (premiado só no 2º)', () => {
    const bet = { numbers: [7, 15, 16, 17, 21, 29] };
    const outcome = checkBet(bet, draw3030());
    expect(outcome.perDraw?.[0]).toEqual({
      draw: 1,
      hits: 1,
      matchedNumbers: [7],
    });
    expect(outcome.perDraw?.[1]).toEqual({
      draw: 2,
      hits: 5,
      matchedNumbers: [15, 16, 17, 21, 29],
    });
    expect(outcome.wins.find((w) => w.tier === 6)?.count).toBe(1); // quina 2º
    expect(outcome.wins.filter((w) => w.draw === 1).every((w) => w.count === 0)).toBe(true);
  });

  it('prêmios dos dois sorteios SOMAM no total estimado (docs/12 §2.6; rateio simulado)', () => {
    // Rateio HIPOTÉTICO só para o teste de SOMA (estrutura do motor, não de
    // valores oficiais — D20: o conferidor usa o rateio do concurso real).
    // Aposta do oráculo §2.9 (k1=6 no 1º, k2=3 no 2º): sena do 1º (1 × 100) +
    // 10 ternos do 2º (10 × 50) = 600; os prêmios dos dois sorteios somam.
    const prizes = [
      { tier: 1, description: 'Sena 1º', winners: 1, prizeCents: 100 },
      { tier: 8, description: 'Terno 2º', winners: 10, prizeCents: 50 },
      { tier: 2, description: 'Quina 1º', winners: 0, prizeCents: 0 },
      { tier: 3, description: 'Quadra 1º', winners: 0, prizeCents: 0 },
      { tier: 4, description: 'Terno 1º', winners: 0, prizeCents: 0 },
      { tier: 5, description: 'Sena 2º', winners: 0, prizeCents: 0 },
      { tier: 6, description: 'Quina 2º', winners: 0, prizeCents: 0 },
      { tier: 7, description: 'Quadra 2º', winners: 0, prizeCents: 0 },
    ];
    const montado = draw3030({
      secondNumbers: [15, 16, 17, 21, 29, 37],
      status: 'completo',
      prizes,
      accumulated: false,
    });
    const outcome = checkBet({ numbers: [...D1_3030, 15, 16] }, montado);
    expect(outcome.estimatedTotalCents).toBe(100 + 10 * 50); // 1º + 2º (docs/12 §2.6)
  });

  it('falha fechada: concurso SEM 2º sorteio lança RangeError (guarda do módulo)', () => {
    const semSegundo = draw3030({ secondNumbers: undefined });
    expect(() => checkBet({ numbers: D1_3030 }, semSegundo)).toThrow(RangeError);
  });

  it('falha fechada: 2º sorteio com tamanho errado lança RangeError (motor)', () => {
    const curto = draw3030({ secondNumbers: D2_3030.slice(0, 5) });
    expect(() => checkBet({ numbers: D1_3030 }, curto)).toThrow(RangeError);
  });
});

describe('check — oráculo do docs/12 §2.9 (duplasena)', () => {
  it('n=8, k1=6 e k2=3 (2º compartilha 37) → 1º: 6:1 · 5:12 · 4:15 · 3:0 — 2º: 3:10', () => {
    // Configuração do §2.9: o 2º sorteio é INDEPENDENTE e pode repetir uma
    // dezena do 1º; trocamos 30 por 37 no 2º montado (globos separados).
    const d2 = [15, 16, 17, 21, 29, 37];
    const montado = draw3030({ secondNumbers: d2, numbers: D1_3030 });
    const bet = { numbers: [...D1_3030, 15, 16] }; // k1 = 6; k2 = 3 (15,16,37)
    const outcome = checkBet(bet, montado);
    expect(outcome.games).toBe(28); // C(8,6)
    expect(outcome.wins.filter((w) => w.draw === 1).map((w) => w.count)).toEqual([1, 12, 15, 0]);
    expect(outcome.wins.filter((w) => w.draw === 2).map((w) => w.count)).toEqual([0, 0, 0, 10]);
  });

  it('n=15, k1=6 → games 5.005; 6:1 · 5:54 · 4:540 · 3:1.680', () => {
    const bet = betWith(D1_3030, 9);
    const outcome = checkBet(bet, draw3030());
    expect(outcome.games).toBe(5005);
    expect(outcome.wins.filter((w) => w.draw === 1).map((w) => w.count)).toEqual([
      1, 54, 540, 1680,
    ]);
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo) contra os DOIS sorteios', () => {
  it('fast-check: para toda aposta válida (6–10 dezenas), analítico = expansão exaustiva nos 2 sorteios', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6 }), // k1 = sorteadas do 1º presentes
        fc.integer({ min: 6, max: 10 }), // n = dezenas marcadas
        (k1, n) => {
          const bet = betWith(D1_3030.slice(0, k1), n - k1);
          expect(bet.numbers).toHaveLength(n);
          const draw = draw3030();
          const outcome = checkBet(bet, draw);
          const oracle = new Map<number, number>([
            [1, 0],
            [2, 0],
            [3, 0],
            [4, 0],
            [5, 0],
            [6, 0],
            [7, 0],
            [8, 0],
          ]);
          for (const game of expandBet(bet, duplaSenaRules)) {
            for (const d of [1, 2] as const) {
              const drawn = d === 1 ? draw.numbers : (draw.secondNumbers ?? []);
              const hits = game.numbers.filter((x) => drawn.includes(x)).length;
              const tier = tierOf(hits, d);
              if (tier !== null) {
                oracle.set(tier, (oracle.get(tier) ?? 0) + 1);
              }
            }
          }
          expect(expandBet(bet, duplaSenaRules)).toHaveLength(outcome.games);
          outcome.wins.forEach((w) => {
            expect(oracle.get(w.tier)).toBe(w.count);
          });
          expect(outcome.perDraw?.[0]?.hits).toBe(k1);
        },
      ),
      { numRuns: 150 },
    );
  });
});

describe('pureza e falha fechada', () => {
  it('check lança RangeError em aposta inválida e não muta as entradas', () => {
    expect(() => checkBet({ numbers: D1_3030.slice(0, 5) }, draw3030())).toThrow(RangeError);
    const bet: Bet = { numbers: [37, 24, 8, 7, 31, 18] };
    const draw = draw3030();
    const snapshot = JSON.stringify(bet);
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(JSON.stringify(bet)).toBe(snapshot);
  });

  it('configuração: preço R$ 3,00 e 4 faixas por sorteio (docs/07 §6)', () => {
    expect(duplaSenaRules.price.value).toBe(300);
    expect(
      duplaSenaRules.prizeTiers.filter(
        (t): t is Extract<TierRule, { kind: 'hits' }> => t.kind === 'hits' && t.draw === 1,
      ),
    ).toHaveLength(4);
    expect(
      duplaSenaRules.prizeTiers.filter(
        (t): t is Extract<TierRule, { kind: 'hits' }> => t.kind === 'hits' && t.draw === 2,
      ),
    ).toHaveLength(4);
    expect(duplaSenaRules.pick).toEqual({ min: 6, max: 15 });
  });
});
