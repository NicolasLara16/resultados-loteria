/**
 * Testes unitários dos helpers puros de `core/adapt-common.ts` (docs/12 §4.1).
 *
 * Cada caso exercita um ramo REAL de normalização/rejeição usado pelos
 * adapters de CAIXA/espelho: truncamento de texto, resumo de erro Zod sem
 * caminho, cidades ganhadoras vazias, `local` do espelho com/sem "em" e
 * consistência com/sem `drawOrder`.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { DrawResult } from '../types';
import {
  ConsistencyError,
  assertDrawBaseConsistency,
  mapCaixaWinnerLocations,
  parseCommunityLocation,
  reaisToCents,
  sanitizeText,
  zodBrief,
} from '../adapt-common';

/** Schema permissivo: aqui o alvo são os ramos FORA da validação do schema. */
const permissive = z.looseObject({});

function drawBase(overrides: Partial<DrawResult> = {}): DrawResult {
  return {
    lottery: 'quina',
    contest: 7164,
    drawDate: '2026-11-10',
    special: false,
    numbers: [26, 30, 50, 62, 65],
    extra: null,
    prizes: [{ tier: 1, description: '5 acertos', winners: 0, prizeCents: 0 }],
    accumulated: true,
    status: 'completo',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/quina/7164',
      fetchedAt: '2026-11-12T13:15:57-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  };
}

describe('sanitizeText', () => {
  it('trunca texto maior que maxLength (ramo de slice)', () => {
    expect(sanitizeText('ABCDEFGHIJ', 4)).toBe('ABCD');
  });

  it('remove controles, apara espaços e devolve undefined para vazio/não-string', () => {
    expect(sanitizeText('  AB\u0000CD  ', 100)).toBe('ABCD');
    expect(sanitizeText(' \u0000 ', 100)).toBeUndefined();
    expect(sanitizeText(null, 100)).toBeUndefined();
  });
});

describe('reaisToCents', () => {
  it('aceita 2 casas e rejeita 3 casas decimais', () => {
    expect(reaisToCents(9968.84)).toBe(996884);
    expect(() => reaisToCents(1.001)).toThrow(ConsistencyError);
  });
});

describe('zodBrief', () => {
  it('resumo com caminho e sem caminho (raiz)', () => {
    expect(zodBrief({ issues: [{ path: ['listaDezenas', 0], message: 'Inválido' }] })).toBe(
      'listaDezenas.0: Inválido',
    );
    expect(zodBrief({ issues: [{ path: [], message: 'raiz quebrada' }] })).toBe(
      '(raiz): raiz quebrada',
    );
  });
});

describe('mapCaixaWinnerLocations', () => {
  it('descarta cidades/UFs vazias e devolve undefined quando nada sobra', () => {
    const mapped = mapCaixaWinnerLocations([
      { municipio: '\u0000', uf: 'MG', ganhadores: 1 },
      { municipio: 'ITURAMA', uf: '\u0000', ganhadores: 1 },
      { municipio: 'ITURAMA', uf: 'MG', ganhadores: 1 },
    ]);
    expect(mapped).toEqual([{ city: 'ITURAMA', uf: 'MG', winners: 1 }]);

    expect(
      mapCaixaWinnerLocations([{ municipio: '\u0000', uf: '\u0000', ganhadores: 1 }]),
    ).toBeUndefined();
    expect(mapCaixaWinnerLocations(null)).toBeUndefined();
    expect(mapCaixaWinnerLocations([])).toBeUndefined();
  });
});

describe('parseCommunityLocation', () => {
  it('separa place/city quando há " em "', () => {
    expect(parseCommunityLocation('ESPAÇO DA SORTE em SÃO PAULO, SP')).toEqual({
      place: 'ESPAÇO DA SORTE',
      city: 'SÃO PAULO, SP',
    });
  });

  it('sem " em " mantém tudo em place e city undefined', () => {
    expect(parseCommunityLocation('CENTRO DE TRADIÇÕES NORDESTINAS')).toEqual({
      place: 'CENTRO DE TRADIÇÕES NORDESTINAS',
      city: undefined,
    });
    expect(parseCommunityLocation(undefined)).toEqual({ place: undefined, city: undefined });
  });
});

describe('assertDrawBaseConsistency — ramo drawOrder', () => {
  const nowIso = '2026-11-12T13:15:57-03:00';

  it('drawOrder ausente é aceito', () => {
    expect(() =>
      assertDrawBaseConsistency(drawBase(), {
        drawSchema: permissive,
        drawSize: 5,
        minDate: '1994-03-13',
        nowIso,
      }),
    ).not.toThrow();
  });

  it('drawOrder que é permutação válida é aceito', () => {
    const draw = drawBase({ drawOrder: [65, 50, 26, 30, 62] });
    expect(() =>
      assertDrawBaseConsistency(draw, {
        drawSchema: permissive,
        drawSize: 5,
        minDate: '1994-03-13',
        nowIso,
      }),
    ).not.toThrow();
  });

  it('drawOrder que não é permutação rejeita', () => {
    const draw = drawBase({ drawOrder: [1, 2, 3, 4, 5] });
    expect(() =>
      assertDrawBaseConsistency(draw, {
        drawSchema: permissive,
        drawSize: 5,
        minDate: '1994-03-13',
        nowIso,
      }),
    ).toThrow(ConsistencyError);
  });
});
