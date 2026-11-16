/**
 * Testes do motor genérico `core/check.ts` (docs/12 §2.1 e §9.1, D31/D33).
 *
 * Os concursos citados são REAIS (docs/07 §14): Dupla Sena 3030 e
 * +Milionária 405. As apostas são sintéticas construídas sobre as dezenas
 * reais. Nenhum dado de concurso é inventado.
 */
import { describe, expect, it } from 'vitest';

import type { Bet, Draw, LotteryRules, ValidationError } from '../types';
import {
  betProgress,
  checkNumericBet,
  countGames,
  surpresinha,
  validateNumericBet,
} from '../check';

/** Erros da validação (lista vazia quando válida). */
function validationErrors(bet: Bet, rules: LotteryRules): ValidationError[] {
  const result = validateNumericBet(bet, rules);
  return result.valid ? [] : result.errors;
}

/** Mega (para comparar motor × regras migradas). */
const megaRules = {
  id: 'megasena',
  universe: { min: 1, max: 60 },
  pick: { min: 6, max: 20 },
  drawSize: 6,
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 6, label: 'Sena' },
    { kind: 'hits', tier: 2, hits: 5, label: 'Quina' },
    { kind: 'hits', tier: 3, hits: 4, label: 'Quadra' },
  ],
  price: { value: 600, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
} as unknown as LotteryRules;

/** Dupla Sena 3030 REAL (docs/07 §14): 1º 7 8 18 24 31 37; 2º 15 16 17 21 29 30. */
const duplaSenaRules = {
  id: 'duplasena',
  universe: { min: 1, max: 50 },
  pick: { min: 6, max: 15 },
  drawSize: 6,
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 6, draw: 1, label: 'Sena 1º' },
    { kind: 'hits', tier: 2, hits: 5, draw: 1, label: 'Quina 1º' },
    { kind: 'hits', tier: 3, hits: 4, draw: 1, label: 'Quadra 1º' },
    { kind: 'hits', tier: 4, hits: 3, draw: 1, label: 'Terno 1º' },
    { kind: 'hits', tier: 5, hits: 6, draw: 2, label: 'Sena 2º' },
    { kind: 'hits', tier: 6, hits: 5, draw: 2, label: 'Quina 2º' },
    { kind: 'hits', tier: 7, hits: 4, draw: 2, label: 'Quadra 2º' },
    { kind: 'hits', tier: 8, hits: 3, draw: 2, label: 'Terno 2º' },
  ],
  price: { value: 300, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
} as unknown as LotteryRules;

const duplaDraw: Draw = {
  lottery: 'duplasena',
  contest: 3030,
  drawDate: '2026-11-09',
  special: false,
  numbers: [7, 8, 18, 24, 31, 37],
  secondNumbers: [15, 16, 17, 21, 29, 30],
  extra: null,
  prizes: [],
  accumulated: false,
  status: 'parcial',
  source: {
    kind: 'caixa-oficial',
    url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/duplasena/3030',
    fetchedAt: '2026-11-12T15:00:00-03:00',
    verifiedOfficial: true,
  },
};

/** +Milionária 405 REAL (docs/07 §14): dezenas 1 15 21 32 34 41; trevos 3 4. */
const maisMilionariaRules = {
  id: 'maismilionaria',
  universe: { min: 1, max: 50 },
  pick: { min: 6, max: 12 },
  drawSize: 6,
  extra: { kind: 'trevos', min: 2, max: 6, universe: { min: 1, max: 6 } },
  prizeTiers: [
    { kind: 'hits', tier: 1, hits: 6, trevos: [2], label: '6 + 2 trevos' },
    { kind: 'hits', tier: 2, hits: 6, trevos: [0, 1], label: '6 + 1 ou nenhum trevo' },
    { kind: 'hits', tier: 3, hits: 5, trevos: [2], label: '5 + 2 trevos' },
    { kind: 'hits', tier: 4, hits: 5, trevos: [0, 1], label: '5 + 1 ou nenhum trevo' },
    { kind: 'hits', tier: 5, hits: 4, trevos: [2], label: '4 + 2 trevos' },
    { kind: 'hits', tier: 6, hits: 4, trevos: [0, 1], label: '4 + 1 ou nenhum trevo' },
    { kind: 'hits', tier: 7, hits: 3, trevos: [2], label: '3 + 2 trevos' },
    { kind: 'hits', tier: 8, hits: 3, trevos: [1], label: '3 + 1 trevo' },
    { kind: 'hits', tier: 9, hits: 2, trevos: [2], label: '2 + 2 trevos' },
    { kind: 'hits', tier: 10, hits: 2, trevos: [1], label: '2 + 1 trevo' },
  ],
  price: { value: 600, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
} as unknown as LotteryRules;

const maisDraw: Draw = {
  lottery: 'maismilionaria',
  contest: 405,
  drawDate: '2026-11-06',
  special: false,
  numbers: [1, 15, 21, 32, 34, 41],
  trevos: [3, 4],
  extra: null,
  prizes: [],
  accumulated: true,
  status: 'parcial',
  source: {
    kind: 'caixa-oficial',
    url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/maismilionaria/405',
    fetchedAt: '2026-11-12T15:00:00-03:00',
    verifiedOfficial: true,
  },
};

describe('validateNumericBet (docs/12 §2.1)', () => {
  it('mensagens com quantidade min = max ("marque exatamente 50" na Lotomania)', () => {
    const lotomania = {
      id: 'lotomania',
      universe: { min: 0, max: 99 },
      pick: { min: 50, max: 50 },
      drawSize: 20,
      prizeTiers: [],
      price: { value: 300, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
    } as unknown as LotteryRules;
    const v = validateNumericBet({ numbers: [1, 2, 3] }, lotomania);
    expect(v.valid).toBe(false);
    if (!v.valid) {
      expect(v.errors.some((e) => e.message.includes('marque exatamente 50'))).toBe(true);
    }
  });

  it('dezenas com 2 dígitos nas mensagens (Lotomania mostra "00")', () => {
    const lotomania = {
      id: 'lotomania',
      universe: { min: 0, max: 99 },
      pick: { min: 50, max: 50 },
      drawSize: 20,
      prizeTiers: [],
      price: { value: 300, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
    } as unknown as LotteryRules;
    const v = validateNumericBet({ numbers: [0, 0, 1, 2, 3, 4] }, lotomania);
    expect(v.valid).toBe(false);
    if (!v.valid) {
      expect(v.errors.some((e) => e.message.includes('00 está repetida'))).toBe(true);
    }
  });

  it('campo que a modalidade não tem é ERRO (trevos na Quina)', () => {
    const quina = {
      id: 'quina',
      universe: { min: 1, max: 80 },
      pick: { min: 5, max: 15 },
      drawSize: 5,
      prizeTiers: [],
      price: { value: 300, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
    } as unknown as LotteryRules;
    const v = validateNumericBet({ numbers: [1, 2, 3, 4, 5], trevos: [1, 2] }, quina);
    expect(v.valid).toBe(false);
    if (!v.valid) {
      expect(v.errors.some((e) => e.field === 'trevos')).toBe(true);
    }
  });

  it('extra obrigatório (time/mês) e trevos 2–6 distintos', () => {
    const diadesorte = {
      id: 'diadesorte',
      universe: { min: 1, max: 31 },
      pick: { min: 7, max: 15 },
      drawSize: 7,
      extra: { kind: 'month', min: 1, max: 1, universe: { min: 1, max: 12 } },
      prizeTiers: [],
      price: { value: 250, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
    } as unknown as LotteryRules;
    const semMes = validateNumericBet({ numbers: [1, 2, 3, 4, 5, 6, 7] }, diadesorte);
    if (!semMes.valid) {
      expect(semMes.errors.some((e) => e.field === 'extra' && e.message.includes('Mês'))).toBe(
        true,
      );
    }
    const comMes = validateNumericBet({ numbers: [1, 2, 3, 4, 5, 6, 7], extra: 3 }, diadesorte);
    expect(comMes.valid).toBe(true);

    const trevosRepetidos = validateNumericBet(
      { numbers: [1, 15, 21, 32, 34, 41], trevos: [3, 3] },
      maisMilionariaRules,
    );
    if (!trevosRepetidos.valid) {
      expect(
        trevosRepetidos.errors.some((e) => e.field === 'trevos' && e.message.includes('repetidos')),
      ).toBe(true);
    }
  });

  it('allowedCombos (P17) bloqueia combinação não permitida', () => {
    const rules = {
      ...maisMilionariaRules,
      allowedCombos: [{ numbers: 6, trevos: 2 }],
    } as LotteryRules;
    const v = validateNumericBet({ numbers: [1, 15, 21, 32, 34, 41, 2], trevos: [3, 4] }, rules);
    expect(v.valid).toBe(false);
    if (!v.valid) {
      expect(v.errors.some((e) => e.message.includes('não é permitida'))).toBe(true);
    }
  });
});

describe('countGames (docs/12 §2.1)', () => {
  it('Mega: C(n, 6)', () => {
    expect(countGames({ numbers: [6, 14, 22, 30, 31, 37] }, megaRules)).toBe(1);
    expect(countGames({ numbers: [6, 14, 22, 30, 31, 37, 40] }, megaRules)).toBe(7);
  });

  it('Timemania/Lotomania: 1 jogo (pick fixo)', () => {
    const timemania = {
      id: 'timemania',
      universe: { min: 1, max: 80 },
      pick: { min: 10, max: 10 },
      drawSize: 7,
      prizeTiers: [],
      price: { value: 350, validFrom: '2026-11-12', sourceUrl: 'https://loterias.caixa.gov.br' },
    } as unknown as LotteryRules;
    expect(countGames({ numbers: Array.from({ length: 10 }, (_, i) => i + 1) }, timemania)).toBe(1);
  });

  it('+Milionária: C(n, 6) × C(t, 2)', () => {
    expect(
      countGames({ numbers: [1, 15, 21, 32, 34, 41], trevos: [3, 4] }, maisMilionariaRules),
    ).toBe(1);
    // C(7,6) × C(3,2) = 7 × 3 = 21
    expect(
      countGames({ numbers: [1, 15, 21, 32, 34, 41, 2], trevos: [3, 4, 5] }, maisMilionariaRules),
    ).toBe(21);
  });
});

describe('checkNumericBet — Dupla Sena (2 sorteios, docs/12 §2.6)', () => {
  it('T14 REAL: 6 acertos no 1º, 0 no 2º → perDraw com os 2 sorteios', () => {
    const outcome = checkNumericBet({ numbers: [7, 8, 18, 24, 31, 37] }, duplaDraw, duplaSenaRules);
    expect(outcome.hits).toBe(6);
    expect(outcome.perDraw).toEqual([
      { draw: 1, hits: 6, matchedNumbers: [7, 8, 18, 24, 31, 37] },
      { draw: 2, hits: 0, matchedNumbers: [] },
    ]);
    const sena1 = outcome.wins.find((w) => w.tier === 1);
    const sena2 = outcome.wins.find((w) => w.tier === 5);
    expect(sena1?.count).toBe(1);
    expect(sena2?.count).toBe(0);
    expect(outcome.prizeStatus).toBe('em-apuracao');
    expect(outcome.estimatedTotalCents).toBeNull();
  });

  it('T15 REAL: 1 no 1º e 5 no 2º → premiado só no 2º', () => {
    const outcome = checkNumericBet(
      { numbers: [7, 15, 16, 17, 21, 29] },
      duplaDraw,
      duplaSenaRules,
    );
    expect(outcome.perDraw?.[0]).toEqual({ draw: 1, hits: 1, matchedNumbers: [7] });
    expect(outcome.perDraw?.[1]).toEqual({
      draw: 2,
      hits: 5,
      matchedNumbers: [15, 16, 17, 21, 29],
    });
    expect(outcome.wins.find((w) => w.tier === 6)?.count).toBe(1);
    expect(outcome.wins.find((w) => w.tier === 2)?.count).toBe(0);
  });
});

describe('checkNumericBet — +Milionária (trevos, docs/12 §2.8)', () => {
  it('T23 REAL: 6 dezenas + 2 trevos → faixa 1 (6 + 2 trevos)', () => {
    const outcome = checkNumericBet(
      { numbers: [1, 15, 21, 32, 34, 41], trevos: [3, 4] },
      maisDraw,
      maisMilionariaRules,
    );
    expect(outcome.games).toBe(1);
    expect(outcome.hitsTrevos).toBe(2);
    expect(outcome.matchedTrevos).toEqual([3, 4]);
    const faixa1 = outcome.wins.find((w) => w.tier === 1);
    expect(faixa1?.count).toBe(1);
    // 6 dezenas acertadas → as faixas de 5/4/3/2 dezenas têm count 0.
    for (const tier of [3, 5, 7, 9] as const) {
      expect(outcome.wins.find((w) => w.tier === tier)?.count).toBe(0);
    }
  });

  it('T24 REAL: 6 dezenas + trevos errados → faixa 2 (6 + nenhum trevo)', () => {
    const outcome = checkNumericBet(
      { numbers: [1, 15, 21, 32, 34, 41], trevos: [1, 2] },
      maisDraw,
      maisMilionariaRules,
    );
    expect(outcome.hitsTrevos).toBe(0);
    expect(outcome.wins.find((w) => w.tier === 1)?.count).toBe(0);
    expect(outcome.wins.find((w) => w.tier === 2)?.count).toBe(1);
  });

  it('oráculo §2.9: n=8 (t=3), k=6 (kt=2) → games 84; faixas 1/2/3/4/5/6 = 1/2/12/24/15/30', () => {
    const bet: Bet = { numbers: [1, 15, 21, 32, 34, 41, 2, 3], trevos: [3, 4, 5] };
    const outcome = checkNumericBet(bet, maisDraw, maisMilionariaRules);
    expect(outcome.games).toBe(84);
    expect(outcome.wins.map((w) => w.count)).toEqual([1, 2, 12, 24, 15, 30, 0, 0, 0, 0]);
  });

  it('oráculo §2.9: n=12 (t=6), k=6 (kt=2) → games 13.860; 1/14/36/504/225/3.150/400/3.200/225/1.800', () => {
    const bet: Bet = {
      numbers: [1, 15, 21, 32, 34, 41, 2, 3, 4, 5, 6, 7],
      trevos: [3, 4, 5, 6, 1, 2],
    };
    const outcome = checkNumericBet(bet, maisDraw, maisMilionariaRules);
    expect(outcome.games).toBe(13860);
    expect(outcome.wins.map((w) => w.count)).toEqual([
      1, 14, 36, 504, 225, 3150, 400, 3200, 225, 1800,
    ]);
  });
});

describe('betProgress (docs/12 §9.1)', () => {
  it('faltam dezenas e extra', () => {
    const progress = betProgress({ numbers: [1, 2, 3, 4, 5] }, megaRules);
    expect(progress).toEqual({ missingNumbers: 1, missingExtra: null, atMax: false, valid: false });
  });

  it('extra de trevos faltando; atMax no limite', () => {
    const progress = betProgress({ numbers: [1, 15, 21, 32, 34, 41] }, maisMilionariaRules);
    expect(progress.missingExtra).toBe('trevos');
    expect(progress.valid).toBe(false);
    const cheio = betProgress(
      { numbers: Array.from({ length: 12 }, (_, i) => i + 1), trevos: [1, 2] },
      maisMilionariaRules,
    );
    expect(cheio.atMax).toBe(true);
    expect(cheio.valid).toBe(true);
  });
});

describe('surpresinha (docs/12 §9.1) — RNG injetado', () => {
  it('gerador determinístico: resultado válido e de pick.min dezenas', () => {
    // randomInt determinístico: 1, 2, 3, ... (sempre sobe)
    let next = 0;
    const randomInt = (min: number, max: number): number => {
      next += 1;
      return min + ((next - 1) % (max - min + 1));
    };
    const bet = surpresinha(megaRules, randomInt);
    expect(bet.numbers).toHaveLength(6);
    expect(validateNumericBet(bet, megaRules).valid).toBe(true);
  });

  it('+Milionária: preenche 2 trevos e passa no validate', () => {
    let next = 0;
    const randomInt = (min: number, max: number): number => {
      next += 1;
      return min + ((next - 1) % (max - min + 1));
    };
    const bet = surpresinha(maisMilionariaRules, randomInt);
    expect(bet.numbers).toHaveLength(6);
    expect(bet.trevos).toHaveLength(2);
    expect(validateNumericBet(bet, maisMilionariaRules).valid).toBe(true);
  });

  it('extra simples (time/mês): preenche extra e passa no validate; falha se RNG inválido', () => {
    const teamRules = {
      ...megaRules,
      id: 'timemania',
      name: 'Timemania (sintética)',
      pick: { min: 10, max: 10 },
      drawSize: 7,
      universe: { min: 1, max: 80 },
      extra: { kind: 'team', min: 1, max: 1, universe: { min: 1, max: 80 } },
      prizeTiers: [
        { tier: 1, kind: 'hits', hits: 7, label: '7 acertos' },
        { tier: 6, kind: 'extra', label: 'Time do Coração' },
      ],
    } as unknown as LotteryRules;
    let next = 0;
    const randomInt = (min: number, max: number): number => {
      next += 1;
      return min + ((next - 1) % (max - min + 1));
    };
    const bet = surpresinha(teamRules, randomInt);
    expect(bet.numbers).toHaveLength(10);
    expect(bet.extra).toBeGreaterThanOrEqual(1);
    expect(bet.extra).toBeLessThanOrEqual(80);
    expect(validateNumericBet(bet, teamRules).valid).toBe(true);

    // Guarda de invariante: RNG devolvendo valor fora do universo dispara RangeError
    expect(() => surpresinha(megaRules, () => 999)).toThrow(RangeError);
    // RNG não inteiro rejeita; RNG constante DENTRO do universo não pendura:
    // esgota o limite de tentativas e lança (regressão do travamento de 13/11).
    expect(() => surpresinha(megaRules, () => 1.5)).toThrow(RangeError);
    expect(() => surpresinha(megaRules, () => 7)).toThrow(/distintos suficientes/);
  });
});

describe('validateNumericBet e checkNumericBet — extra simples, trevos inválidos e fail-closed', () => {
  const teamRules = {
    ...megaRules,
    id: 'timemania',
    name: 'Timemania (sintética)',
    pick: { min: 10, max: 10 },
    drawSize: 7,
    universe: { min: 1, max: 80 },
    extra: { kind: 'team', min: 1, max: 1, universe: { min: 1, max: 80 } },
    prizeTiers: [
      { tier: 1, kind: 'hits', hits: 7, label: '7 acertos' },
      { tier: 6, kind: 'extra', label: 'Time do Coração' },
    ],
  } as unknown as LotteryRules;

  const monthRules = {
    ...megaRules,
    id: 'diadesorte',
    name: 'Dia de Sorte (sintética)',
    pick: { min: 7, max: 7 },
    drawSize: 7,
    universe: { min: 1, max: 31 },
    extra: { kind: 'month', min: 1, max: 1, universe: { min: 1, max: 12 } },
    prizeTiers: [
      { tier: 1, kind: 'hits', hits: 7, label: '7 acertos' },
      { tier: 5, kind: 'extra', label: 'Mês da Sorte' },
    ],
  } as unknown as LotteryRules;

  it('rejeita bet.numbers não-array', () => {
    const res = validateNumericBet({ numbers: 'bad' as unknown as number[] }, megaRules);
    expect(res.valid).toBe(false);
    expect(validationErrors({ numbers: 'bad' as unknown as number[] }, megaRules)[0]?.field).toBe(
      'numbers',
    );
  });

  it('valida extra simples (team e month): ausente, fora da faixa e não-inteiro', () => {
    const baseTeam: Bet = { numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
    expect(validationErrors(baseTeam, teamRules).map((e) => e.message)).toContain(
      'Escolha o Time do Coração.',
    );
    expect(
      validationErrors({ ...baseTeam, extra: 0 }, teamRules).some(
        (e) => e.field === 'extra' && e.message.includes('Time do Coração'),
      ),
    ).toBe(true);

    const baseMonth: Bet = { numbers: [1, 2, 3, 4, 5, 6, 7] };
    expect(validationErrors(baseMonth, monthRules).map((e) => e.message)).toContain(
      'Escolha o Mês da Sorte.',
    );
    expect(
      validationErrors({ ...baseMonth, extra: 13 }, monthRules).some(
        (e) => e.field === 'extra' && e.message.includes('Mês da Sorte'),
      ),
    ).toBe(true);
    expect(
      validationErrors({ ...baseMonth, extra: 1.5 }, monthRules).some((e) => e.field === 'extra'),
    ).toBe(true);
  });

  it('valida trevos: ausente, poucos, muitos, fora da faixa e repetidos', () => {
    const nums = [1, 2, 3, 4, 5, 6];
    expect(validationErrors({ numbers: nums }, maisMilionariaRules)).toContainEqual({
      field: 'trevos',
      message: 'Marque 2 trevos.',
    });
    expect(validationErrors({ numbers: nums, trevos: [1] }, maisMilionariaRules)).toContainEqual({
      field: 'trevos',
      message: 'A aposta tem 1 trevo; marque pelo menos 2.',
    });
    expect(
      validationErrors({ numbers: nums, trevos: [1, 2, 3, 4, 5, 6, 1] }, maisMilionariaRules),
    ).toContainEqual({
      field: 'trevos',
      message: 'A aposta tem 7 trevos; marque no máximo 6.',
    });
    expect(
      validationErrors({ numbers: nums, trevos: [0, 7] }, maisMilionariaRules).filter(
        (e) => e.field === 'trevos',
      ),
    ).toHaveLength(2);
    expect(validationErrors({ numbers: nums, trevos: [2, 2] }, maisMilionariaRules)).toContainEqual(
      {
        field: 'trevos',
        message: 'Há trevos repetidos. Remova a duplicata.',
      },
    );
  });

  it('checkNumericBet com extra simples: acerta e erra extra; rateio incompleto falha fechado', () => {
    const drawTeam: Draw = {
      ...duplaDraw,
      lottery: 'timemania',
      numbers: [1, 2, 3, 4, 5, 6, 7],
      secondNumbers: undefined,
      extra: { kind: 'team', id: 10, label: 'Time 10' },
      prizes: [
        { tier: 1, description: '7 acertos', winners: 1, prizeCents: 100_000 },
        { tier: 6, description: 'Time do Coração', winners: 50, prizeCents: 850 },
      ],
      status: 'completo',
    };
    const hitRes = checkNumericBet(
      { numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], extra: 10 },
      drawTeam,
      teamRules,
    );
    expect(hitRes.hitExtra).toBe(true);
    expect(hitRes.estimatedTotalCents).toBe(100_850);

    const missRes = checkNumericBet(
      { numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], extra: 9 },
      drawTeam,
      teamRules,
    );
    expect(missRes.hitExtra).toBe(false);
    expect(missRes.estimatedTotalCents).toBe(100_000);

    // Rateio completo sem a faixa extra → fail-closed (RangeError)
    const missingExtraPrize: Draw = {
      ...drawTeam,
      prizes: [{ tier: 1, description: '7 acertos', winners: 1, prizeCents: 100_000 }],
    };
    expect(() =>
      checkNumericBet(
        { numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], extra: 10 },
        missingExtraPrize,
        teamRules,
      ),
    ).toThrow(RangeError);

    // Rateio completo sem uma faixa de acertos → fail-closed (RangeError)
    const missingHitsPrize: Draw = {
      ...drawTeam,
      prizes: [{ tier: 6, description: 'Time do Coração', winners: 50, prizeCents: 850 }],
    };
    expect(() =>
      checkNumericBet(
        { numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], extra: 10 },
        missingHitsPrize,
        teamRules,
      ),
    ).toThrow(RangeError);

    // Concurso sem dezenas sorteadas → RangeError
    expect(() =>
      checkNumericBet({ numbers: [1, 2, 3, 4, 5, 6] }, { ...duplaDraw, numbers: [] }, megaRules),
    ).toThrow(RangeError);
  });

  it('betProgress com extra simples (team)', () => {
    expect(betProgress({ numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, teamRules)).toEqual({
      missingNumbers: 0,
      missingExtra: 'team',
      atMax: true,
      valid: false,
    });
  });
});
