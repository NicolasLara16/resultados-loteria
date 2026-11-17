/**
 * Testes das regras da Timemania (docs/07 §7, docs/12 §2.2/§2.7/§2.9).
 *
 * Concurso REAL do docs/07 §14 (T16/T17): 2466 (10/11/2026) — dezenas
 * `16 17 48 49 53 56 64` e time sorteado `GUARANI /SP` (rótulo observado no
 * payload real, registrado no docs/07 §14; o ID do time na lista oficial é
 * P15/F7 e NÃO existe ainda — os testes usam um id de teste arbitrário,
 * IGUAL na aposta e no concurso; a conferência compara ids, nunca strings,
 * D15). Como o `tier` é PROVISÓRIO (P16), os testes de conferência usam
 * concursos `parcial` — nada de prêmio inventado (D20).
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import type { Bet, Draw } from '../../core/types';
import { timemaniaRules, validateBet, checkBet } from '../rules';
import { expandBet } from '../../core/combinatorics';

/** Dezenas REAIS do concurso 2466 (docs/07 §14): sorteio de 7. */
const DEZENAS_2466: number[] = [16, 17, 48, 49, 53, 56, 64];

/** Id de TESTE do time (P15/F7 pendente: a lista oficial de 80 times não
 * existe no repositório e nada é inventado — só o igualdade de ids importa
 * para o motor, D15). */
const TIME_TESTE = 42;

/** Concurso 2466 em `parcial` (rateio não publicado; tier não importa). */
function draw2466(overrides: Partial<Draw> = {}): Draw {
  return {
    lottery: 'timemania',
    contest: 2466,
    drawDate: '2026-11-10',
    special: false,
    numbers: [...DEZENAS_2466],
    extra: { kind: 'team', id: TIME_TESTE, label: 'GUARANI /SP' }, // rótulo real do payload (docs/07 §14); id pendente P15
    prizes: [],
    accumulated: false,
    nextContest: 2467,
    status: 'parcial',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/timemania/2466',
      fetchedAt: '2026-11-17T10:00:00-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

/**
 * Aposta FIXA de 10 dezenas: as `hits` primeiras sorteadas do 2466 + extras
 * NÃO sorteadas (universo 1–80; o sorteio tem 7).
 */
function betWith(hits: number[], extraCount: number): Bet {
  const drawn = new Set(DEZENAS_2466);
  const extras: number[] = [];
  for (let n = 1; extras.length < extraCount && n <= 80; n++) {
    if (!drawn.has(n) && !hits.includes(n)) {
      extras.push(n);
    }
  }
  return { numbers: [...hits, ...extras].sort((a, b) => a - b), extra: TIME_TESTE };
}

describe('validate — erros pt-BR (docs/12 §2.7)', () => {
  it('aposta válida: exatamente 10 dezenas + 1 time', () => {
    expect(validateBet(betWith(DEZENAS_2466, 3))).toEqual({ valid: true });
  });

  it('9 e 11 dezenas são INVÁLIDAS (aposta fixa 10–10): "marque exatamente 10"', () => {
    const v9 = validateBet(betWith(DEZENAS_2466, 2));
    expect(v9.valid).toBe(false);
    if (!v9.valid) {
      expect(v9.errors.some((e) => e.message.includes('marque exatamente 10'))).toBe(true);
    }
    const v11 = validateBet(betWith(DEZENAS_2466, 4));
    expect(v11.valid).toBe(false);
    if (!v11.valid) {
      expect(v11.errors.some((e) => e.message.includes('no máximo 10'))).toBe(true);
    }
  });

  it('Time do Coração OBRIGATÓRIO e dentro de 1–80 (D15)', () => {
    const semTime = validateBet({ numbers: betWith(DEZENAS_2466, 3).numbers });
    expect(semTime.valid).toBe(false);
    if (!semTime.valid) {
      expect(semTime.errors.some((e) => e.message.includes('Time do Coração'))).toBe(true);
    }
    const fora = validateBet({ ...betWith(DEZENAS_2466, 3), extra: 81 });
    expect(fora.valid).toBe(false);
    if (!fora.valid) {
      expect(fora.errors.some((e) => e.message.includes('id entre 1 e 80'))).toBe(true);
    }
    const zero = validateBet({ ...betWith(DEZENAS_2466, 3), extra: 0 });
    expect(zero.valid).toBe(false);
  });

  it('dezena fora do universo (0 e 81), duplicada e trevos são erros', () => {
    const v0 = validateBet(betWith([0], 9));
    expect(v0.valid).toBe(false);
    if (!v0.valid) expect(v0.errors.some((e) => e.message.includes('00'))).toBe(true);
    const v81 = validateBet(betWith([81], 9));
    expect(v81.valid).toBe(false);
    if (!v81.valid) expect(v81.errors.some((e) => e.message.includes('81'))).toBe(true);
    const dup = validateBet({ ...betWith([...DEZENAS_2466, 16, 16, 16], 0) });
    expect(dup.valid).toBe(false);
    if (!dup.valid) expect(dup.errors.some((e) => e.message.includes('repetida'))).toBe(true);
    const trevos = validateBet({ ...betWith(DEZENAS_2466, 3), trevos: [1, 2] });
    expect(trevos.valid).toBe(false);
    if (!trevos.valid) expect(trevos.errors.some((e) => e.field === 'trevos')).toBe(true);
  });
});

describe('check — casos T16 e T17 contra o sorteio REAL 2466 (docs/07 §14)', () => {
  it('T16: 7 acertos + Time do Coração → 2 prêmios na mesma aposta', () => {
    const bet = betWith(DEZENAS_2466, 3); // [16,17,48,49,53,56,64,1,2,3] + time
    const outcome = checkBet(bet, draw2466());
    expect(outcome.hits).toBe(7);
    expect(outcome.matchedNumbers).toEqual(DEZENAS_2466);
    expect(outcome.games).toBe(1); // aposta fixa de 10 (pick 10–10)
    expect(outcome.hitExtra).toBe(true);
    expect(outcome.wins.find((w) => w.kind === 'hits' && w.tier === 1)).toEqual({
      tier: 1,
      kind: 'hits',
      hits: 7,
      label: '7 acertos',
      count: 1,
      unitPrizeCents: null, // parcial (D9)
    });
    const extra = outcome.wins.find((w) => w.kind === 'extra');
    expect(extra).toEqual({
      tier: 6, // tier PROVISÓRIO (P16)
      kind: 'extra',
      hits: null,
      label: 'Time do Coração',
      count: 1, // games = 1
      unitPrizeCents: null,
    });
  });

  it('T17: 5 acertos e time ERRADO → só 1 prêmio (faixa de 5)', () => {
    const bet = betWith(DEZENAS_2466.slice(0, 5), 5); // +60,70,1,2,3 (não sorteadas)
    const betErrado: Bet = { ...bet, extra: TIME_TESTE + 1 };
    const outcome = checkBet(betErrado, draw2466());
    expect(outcome.hits).toBe(5);
    expect(outcome.hitExtra).toBe(false);
    expect(outcome.wins.find((w) => w.kind === 'hits' && w.tier === 3)?.count).toBe(1);
    expect(outcome.wins.find((w) => w.kind === 'extra')?.count).toBe(0);
    expect(
      outcome.wins
        .filter((w) => w.kind === 'hits')
        .every((w) => (w.tier === 3 ? w.count === 1 : w.count === 0)),
    ).toBe(true);
  });

  it('k=3 premia a menor faixa; k ≤ 2 não premia nada (só premia k ≥ 3)', () => {
    const terno = checkBet(betWith(DEZENAS_2466.slice(0, 3), 7), draw2466());
    expect(terno.hits).toBe(3);
    expect(terno.wins.find((w) => w.kind === 'hits' && w.tier === 5)?.count).toBe(1);
    const nada = checkBet(betWith(DEZENAS_2466.slice(0, 2), 8), draw2466());
    expect(nada.hits).toBe(2);
    expect(nada.wins.filter((w) => w.kind === 'hits').every((w) => w.count === 0)).toBe(true);
  });

  it('guarda P15/F7: draw com time id 0 (sem mapeamento) BLOQUEIA a conferência por time', () => {
    const semMapeamento = draw2466({ extra: { kind: 'team', id: 0, label: 'GUARANI /SP' } });
    expect(() => checkBet(betWith(DEZENAS_2466, 3), semMapeamento)).toThrow(/P15\/F7/);
  });

  it('concurso sem time sorteado (extra null) → hitExtra false, sem erro', () => {
    const semTime = draw2466({ extra: null });
    const outcome = checkBet(betWith(DEZENAS_2466, 3), semTime);
    expect(outcome.hitExtra).toBe(false);
    expect(outcome.wins.find((w) => w.kind === 'extra')?.count).toBe(0);
  });
});

describe('check — oráculo do docs/12 §2.9 (timemania)', () => {
  it('n=10, k=7 → games 1; 7 acertos: 1 prêmio', () => {
    const outcome = checkBet(betWith(DEZENAS_2466, 3), draw2466());
    expect(outcome.games).toBe(1);
    expect(outcome.wins.filter((w) => w.kind === 'hits').map((w) => w.count)).toEqual([
      1, 0, 0, 0, 0,
    ]);
  });

  it('n=10, k=3 → games 1; 3 acertos: 1 prêmio', () => {
    const outcome = checkBet(betWith(DEZENAS_2466.slice(0, 3), 7), draw2466());
    expect(outcome.games).toBe(1);
    expect(outcome.wins.filter((w) => w.kind === 'hits').map((w) => w.count)).toEqual([
      0, 0, 0, 0, 1,
    ]);
  });
});

describe('propriedade (D14): analítico = expandBet (oráculo), k de 0 a 7', () => {
  it('fast-check: aposta fixa de 10 rende EXATAMENTE a faixa igual a k (k ≥ 3 premia)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 7 }), fc.boolean(), (k, acertaTime) => {
        const bet = betWith(DEZENAS_2466.slice(0, k), 10 - k);
        if (!acertaTime) {
          bet.extra = TIME_TESTE + 1;
        }
        const draw = draw2466();
        const outcome = checkBet(bet, draw);
        const games = expandBet(bet, timemaniaRules);
        expect(games).toHaveLength(1); // aposta fixa de 10 = 1 jogo simples
        expect(outcome.games).toBe(1);
        // Oráculo: o único jogo simples tem k acertos → só a faixa k vale 1.
        const game = games[0];
        if (!game) throw new Error('oráculo sem jogo (bug interno)');
        const hits = game.numbers.filter((x) => DEZENAS_2466.includes(x)).length;
        expect(hits).toBe(k);
        outcome.wins.forEach((w) => {
          if (w.kind === 'hits') {
            expect(w.count).toBe(w.hits === k && k >= 3 ? 1 : 0);
          } else {
            expect(w.count).toBe(acertaTime ? 1 : 0);
          }
        });
        expect(outcome.hitExtra).toBe(acertaTime);
      }),
      { numRuns: 100 },
    );
  });
});

describe('pureza e falha fechada', () => {
  it('check lança RangeError em aposta inválida e não muta as entradas', () => {
    expect(() => checkBet({ numbers: DEZENAS_2466, extra: TIME_TESTE }, draw2466())).toThrow(
      RangeError,
    );
    const bet = betWith(DEZENAS_2466, 3);
    const snapshot = JSON.stringify(bet);
    const draw = draw2466();
    const a = checkBet(bet, draw);
    const b = checkBet(bet, draw);
    expect(a).toEqual(b);
    expect(JSON.stringify(bet)).toBe(snapshot);
  });

  it('configuração: preço R$ 3,50, faixas 7–3 + Time, extra team 1–80 (docs/07 §7)', () => {
    expect(timemaniaRules.price.value).toBe(350);
    expect(timemaniaRules.pick).toEqual({ min: 10, max: 10 });
    expect(timemaniaRules.drawSize).toBe(7);
    expect(timemaniaRules.extra).toEqual({
      kind: 'team',
      min: 1,
      max: 1,
      universe: { min: 1, max: 80 },
    });
    expect(
      timemaniaRules.prizeTiers
        .filter((t) => t.kind === 'hits')
        .map((t) => (t.kind === 'hits' ? t.hits : null)),
    ).toEqual([7, 6, 5, 4, 3]);
  });
});
