/**
 * Testes das FÁBRICAS Zod de `core/caixa-schema.ts` (docs/12 §4.1, D32).
 *
 * As fábricas são usadas por todas as modalidades; os ramos de `secondDraw`,
 * `trevos` e `extraKind` só são exercitados quando uma modalidade com esses
 * campos passa a existir. Aqui eles são exercitados com payloads derivados de
 * fixtures reais, verificando ACEITAÇÃO e REJEIÇÃO — não apenas chamadas
 * vazias para inflar a contagem de cobertura.
 *
 * `toDomainDraw` é a conversão para o tipo de domínio (null → undefined) usada
 * na leitura do snapshot (D23); ambos os lados de cada optional são testados.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  DezenaSchema,
  makeCaixaPayloadSchema,
  makeCommunityPayloadSchema,
  makeDrawSchema,
  makeSnapshotSchema,
  toDomainDraw,
} from '../caixa-schema';
import type { ParsedDrawShape } from '../caixa-schema';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures');

function fixtureRaw(lottery: string, name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(FIXTURES_DIR, lottery, name), 'utf8')) as Record<
    string,
    unknown
  >;
}

function caixaSource(): {
  kind: 'caixa-oficial';
  url: string;
  fetchedAt: string;
  verifiedOfficial: boolean;
} {
  return {
    kind: 'caixa-oficial',
    url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/3084',
    fetchedAt: '2026-11-12T13:15:57-03:00',
    verifiedOfficial: true,
  };
}

/** Draw normalizado mínimo (derivado do 3084) para alimentar makeDrawSchema. */
function drawBase(): Record<string, unknown> {
  return {
    lottery: 'megasena',
    contest: 3084,
    drawDate: '2026-11-10',
    special: false,
    numbers: [6, 14, 22, 30, 31, 37],
    extra: null,
    prizes: [{ tier: 1, description: '6 acertos', winners: 1, prizeCents: 328794991 }],
    accumulated: false,
    status: 'completo',
    source: caixaSource(),
  };
}

describe('DezenaSchema (D13: "00".."99" como string)', () => {
  it('aceita duas dezenas e rejeita formato inválido', () => {
    expect(DezenaSchema.safeParse('06').success).toBe(true);
    expect(DezenaSchema.safeParse('00').success).toBe(true);
    expect(DezenaSchema.safeParse('6').success).toBe(false);
    expect(DezenaSchema.safeParse('abc').success).toBe(false);
  });
});

describe('makeCaixaPayloadSchema — ramos secondDraw e trevos', () => {
  const schema = makeCaixaPayloadSchema({
    tipoJogo: 'MEGA_SENA',
    drawSize: 6,
    secondDraw: true,
    trevos: true,
  });

  function payload(): Record<string, unknown> {
    const raw = structuredClone(fixtureRaw('megasena', '3084.caixa.json')) as Record<
      string,
      unknown
    >;
    // 2º sorteio (dupla) e trevos (mais-milionária): campos exigidos pelos ramos.
    raw.listaDezenasSegundoSorteio = ['01', '02', '03', '04', '05', '06'];
    raw.trevosSorteados = ['3', 5]; // string e número (P19: formato ainda não fixado)
    return raw;
  }

  it('aceita payload com 2º sorteio e trevos em formatos mistos', () => {
    const parsed = schema.safeParse(payload());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.listaDezenasSegundoSorteio).toHaveLength(6);
      expect(parsed.data.trevosSorteados).toEqual(['3', 5]);
    }
  });

  it('rejeita 2º sorteio ausente ou com quantidade errada', () => {
    const semSegundo = payload();
    delete semSegundo.listaDezenasSegundoSorteio;
    expect(schema.safeParse(semSegundo).success).toBe(false);

    expect(
      schema.safeParse({ ...payload(), listaDezenasSegundoSorteio: ['01', '02'] }).success,
    ).toBe(false);
  });

  it('rejeita trevos ausentes ou com quantidade diferente de 2', () => {
    const semTrevos = payload();
    delete semTrevos.trevosSorteados;
    expect(schema.safeParse(semTrevos).success).toBe(false);

    expect(schema.safeParse({ ...payload(), trevosSorteados: ['3'] }).success).toBe(false);
    expect(schema.safeParse({ ...payload(), trevosSorteados: ['3', 5, 6] }).success).toBe(false);
  });

  it('ramo padrão (sem secondDraw/trevos) aceita a fixture real e ignora campos extras (looseObject, P8)', () => {
    const simples = makeCaixaPayloadSchema({ tipoJogo: 'LOTOFACIL', drawSize: 15 });
    const raw = { ...fixtureRaw('lotofacil', '3826.caixa.json'), campoNovo: 'futuro' };
    const parsed = simples.safeParse(raw);
    expect(parsed.success).toBe(true);
  });
});

describe('makeCommunityPayloadSchema — ramo trevos', () => {
  const schema = makeCommunityPayloadSchema({
    loteria: 'maismilionaria',
    drawSize: 6,
    trevos: true,
  });

  function payload(): Record<string, unknown> {
    const raw = structuredClone(fixtureRaw('megasena', '3084.loteriascaixa.json')) as Record<
      string,
      unknown
    >;
    raw.loteria = 'maismilionaria';
    raw.trevos = [2, '4'];
    return raw;
  }

  it('aceita trevos no espelho e rejeita quantidade inválida', () => {
    const parsed = schema.safeParse(payload());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.trevos).toEqual([2, '4']);
    }
    expect(schema.safeParse({ ...payload(), trevos: [2] }).success).toBe(false);
  });

  it('ramo padrão (sem trevos) aceita o espelho real da Quina', () => {
    const simples = makeCommunityPayloadSchema({ loteria: 'quina', drawSize: 5 });
    expect(simples.safeParse(fixtureRaw('quina', '7164.loteriascaixa.json')).success).toBe(true);
  });
});

describe('makeDrawSchema — ramos secondDraw, trevos e extraKind', () => {
  const schema = makeDrawSchema({
    lottery: 'megasena',
    universe: { min: 1, max: 60 },
    drawSize: 6,
    maxTiers: 3,
    secondDraw: true,
    trevos: true,
    extraKind: 'month',
  });

  it('aceita Draw com 2º sorteio, trevos e extra (mês)', () => {
    const parsed = schema.safeParse({
      ...drawBase(),
      secondNumbers: [1, 2, 3, 4, 5, 6],
      trevos: [2, 4],
      extra: { kind: 'month', id: 3, label: 'Março' },
    });
    expect(parsed.success).toBe(true);
  });

  it('rejeita extra com kind divergente e trevos/2º sorteio malformados', () => {
    expect(
      schema.safeParse({
        ...drawBase(),
        extra: { kind: 'team', id: 3, label: 'Time' },
      }).success,
    ).toBe(false);
    expect(schema.safeParse({ ...drawBase(), trevos: [2, 4, 6] }).success).toBe(false);
    expect(schema.safeParse({ ...drawBase(), secondNumbers: [1, 2, 3] }).success).toBe(false);
  });

  it('aceita extra null e campos opcionais ausentes', () => {
    expect(schema.safeParse({ ...drawBase(), extra: null }).success).toBe(true);
  });

  it('ramo padrão (sem extraKind) exige extra null', () => {
    const simples = makeDrawSchema({
      lottery: 'quina',
      universe: { min: 1, max: 80 },
      drawSize: 5,
      maxTiers: 4,
    });
    const quinaDraw = {
      lottery: 'quina',
      contest: 7164,
      drawDate: '2026-11-10',
      special: false,
      numbers: [26, 30, 50, 62, 65],
      extra: null,
      prizes: [{ tier: 1, description: '5 acertos', winners: 0, prizeCents: 0 }],
      accumulated: true,
      status: 'completo',
      source: caixaSource(),
    };
    expect(simples.safeParse(quinaDraw).success).toBe(true);
    expect(
      simples.safeParse({ ...quinaDraw, extra: { kind: 'month', id: 1, label: 'Jan' } }).success,
    ).toBe(false);
  });
});

describe('makeSnapshotSchema — validação na leitura (D23)', () => {
  it('aceita snapshot íntegro e rejeita versão/loteria divergentes', () => {
    const drawSchema = makeDrawSchema({
      lottery: 'megasena',
      universe: { min: 1, max: 60 },
      drawSize: 6,
      maxTiers: 3,
    });
    const draw = drawSchema.parse(drawBase());
    const snapshot = makeSnapshotSchema('megasena', drawSchema);
    expect(
      snapshot.safeParse({ schemaVersion: 1, lottery: 'megasena', draws: [draw] }).success,
    ).toBe(true);
    expect(
      snapshot.safeParse({ schemaVersion: 2, lottery: 'megasena', draws: [draw] }).success,
    ).toBe(false);
    expect(snapshot.safeParse({ schemaVersion: 1, lottery: 'quina', draws: [draw] }).success).toBe(
      false,
    );
  });
});

describe('toDomainDraw — conversão null/undefined dos opcionais', () => {
  const base: ParsedDrawShape = {
    lottery: 'megasena',
    contest: 3084,
    drawDate: '2026-11-10',
    special: false,
    numbers: [6, 14, 22, 30, 31, 37],
    drawOrder: null,
    secondNumbers: null,
    trevos: null,
    extra: null,
    prizes: [{ tier: 1, description: '6 acertos', winners: 1, prizeCents: 328794991 }],
    accumulated: false,
    nextContest: null,
    nextDrawDate: null,
    nextEstimateCents: null,
    location: null,
    winnerLocations: null,
    status: 'completo',
    source: { ...caixaSource(), sha256: null },
  };

  it('null nos opcionais vira undefined no domínio', () => {
    const draw = toDomainDraw(base);
    expect(draw.drawOrder).toBeUndefined();
    expect(draw.secondNumbers).toBeUndefined();
    expect(draw.trevos).toBeUndefined();
    expect(draw.nextContest).toBeUndefined();
    expect(draw.nextDrawDate).toBeUndefined();
    expect(draw.nextEstimateCents).toBeUndefined();
    expect(draw.location).toBeUndefined();
    expect(draw.winnerLocations).toBeUndefined();
    expect(draw.source.sha256).toBeUndefined();
  });

  it('valores presentes são preservados (inclui location com place/city nulos)', () => {
    const draw = toDomainDraw({
      ...base,
      drawOrder: [37, 14],
      secondNumbers: [1, 2],
      trevos: [2, 4],
      nextContest: 3085,
      nextDrawDate: '2026-11-12',
      nextEstimateCents: 2_000_000_000,
      location: { place: 'ESPAÇO DA SORTE', city: null },
      winnerLocations: [{ city: 'ITURAMA', uf: 'MG', winners: 1 }],
      source: { ...caixaSource(), sha256: 'a'.repeat(64) },
    });
    expect(draw.drawOrder).toEqual([37, 14]);
    expect(draw.secondNumbers).toEqual([1, 2]);
    expect(draw.trevos).toEqual([2, 4]);
    expect(draw.nextContest).toBe(3085);
    expect(draw.nextDrawDate).toBe('2026-11-12');
    expect(draw.nextEstimateCents).toBe(2_000_000_000);
    expect(draw.location).toEqual({ place: 'ESPAÇO DA SORTE', city: undefined });
    expect(draw.winnerLocations).toEqual([{ city: 'ITURAMA', uf: 'MG', winners: 1 }]);
    expect(draw.source.sha256).toBe('a'.repeat(64));
  });
});
