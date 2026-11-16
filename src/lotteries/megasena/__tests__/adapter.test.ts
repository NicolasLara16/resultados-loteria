/**
 * Testes do schema + adapter da Mega-Sena contra FIXTURES REAIS
 * (docs/09 §1 e §7). Cada fixture carrega a resposta bruta byte a byte da
 * fonte, com `.meta.json` { url, fetchedAt, sha256, httpStatus }.
 *
 * Fixtures (capturadas em 2026-11-12, GET apenas, URLs do docs/01):
 * - 3084.caixa.json       (servicebus2, completo, normal)
 * - 3084.guidi.json       (espelho, formato bruto idêntico)
 * - 3084.loteriascaixa.json (espelho, formato próprio)
 * - 3080.caixa.json       (acumulado: sena com 0 ganhadores)
 * - 2955.caixa.json       (Mega da Virada 2025, especial)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import {
  ConsistencyError,
  adaptCaixaMegaSena,
  adaptCommunityMegaSena,
  assertContestDateOrder,
  assertDrawConsistency,
  brDateToIso,
  reaisToCents,
  sanitizeText,
} from '../adapter';
import { resolveHitTier, zodBrief } from '../../core/adapt-common';
import { megaSenaRules as megaRules } from '../rules';
import { CaixaMegaSenaPayloadSchema, DrawSchema, DrawSnapshotSchema } from '../schema';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'megasena');

function loadFixture(name: string): {
  raw: unknown;
  body: string;
  meta: { url: string; fetchedAt: string; sha256: string; httpStatus: number };
} {
  const body = readFileSync(join(FIXTURES_DIR, name), 'utf8');
  const meta = JSON.parse(
    readFileSync(join(FIXTURES_DIR, name.replace(/\.json$/, '.meta.json')), 'utf8'),
  ) as {
    url: string;
    fetchedAt: string;
    sha256: string;
    httpStatus: number;
  };
  return { raw: JSON.parse(body) as unknown, body, meta };
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Compara o Draw sem a rastreabilidade de origem (fixtures diferentes, mesmo dado). */
function withoutSource(draw: DrawResult): Omit<DrawResult, 'source'> {
  const copy = { ...draw };
  delete (copy as Partial<DrawResult>).source;
  return copy;
}

const CAIXA_URL_3084 = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/3084';

function caixaSource(
  url: string,
  fetchedAt: string,
  sha?: string,
  verifiedOfficial = true,
): DrawSource {
  return { kind: 'caixa-oficial', url, fetchedAt, verifiedOfficial, sha256: sha };
}

describe('fixtures reais: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '3084.caixa.json',
      '3084.guidi.json',
      '3084.loteriascaixa.json',
      '3080.caixa.json',
      '2955.caixa.json',
    ]) {
      const fixture = loadFixture(name);
      expect(sha256(fixture.body)).toBe(fixture.meta.sha256);
      expect(fixture.meta.httpStatus).toBe(200);
      expect(fixture.meta.url).toMatch(/^https:\/\//);
    }
  });
});

describe('adapter CAIXA — concurso 3084 campo a campo (docs/09 §7)', () => {
  const fixture = loadFixture('3084.caixa.json');
  const draw = adaptCaixaMegaSena(
    fixture.raw,
    caixaSource(fixture.meta.url, fixture.meta.fetchedAt, fixture.meta.sha256),
  );

  it('dezenas, data, concurso e ordem física', () => {
    expect(draw.contest).toBe(3084);
    expect(draw.drawDate).toBe('2026-11-10');
    expect(draw.numbers).toEqual([6, 14, 22, 30, 31, 37]);
    expect(draw.drawOrder).toEqual([37, 14, 31, 6, 22, 30]);
    expect(draw.lottery).toBe('megasena');
    expect(draw.extra).toBeNull();
  });

  it('rateio oficial em centavos (D27): 328794991 / 2834440 / 51866', () => {
    expect(draw.prizes).toEqual([
      { tier: 1, description: '6 acertos', winners: 1, prizeCents: 328794991 },
      { tier: 2, description: '5 acertos', winners: 29, prizeCents: 2834440 },
      { tier: 3, description: '4 acertos', winners: 2264, prizeCents: 51866 },
    ]);
    expect(draw.accumulated).toBe(false);
    expect(draw.status).toBe('completo');
  });

  it('próximo concurso, estimativa e local', () => {
    expect(draw.nextContest).toBe(3085);
    expect(draw.nextDrawDate).toBe('2026-11-12');
    expect(draw.nextEstimateCents).toBe(2_000_000_000);
    expect(draw.location?.place).toBe('ESPAÇO DA SORTE');
    expect(draw.location?.city).toBe('SÃO PAULO, SP');
    expect(draw.winnerLocations).toEqual([{ city: 'ITURAMA', uf: 'MG', winners: 1 }]);
  });

  it('especial=false e rastreabilidade completa (P2/P3)', () => {
    expect(draw.special).toBe(false);
    expect(draw.source.kind).toBe('caixa-oficial');
    expect(draw.source.url).toBe(CAIXA_URL_3084);
    expect(draw.source.fetchedAt).toBe(fixture.meta.fetchedAt);
    expect(draw.source.sha256).toBe(fixture.meta.sha256);
    expect(draw.source.verifiedOfficial).toBe(true);
  });
});

describe('espelhos do 3084 normalizam para o mesmo Draw (P12)', () => {
  const base = adaptCaixaMegaSena(
    loadFixture('3084.caixa.json').raw,
    caixaSource(CAIXA_URL_3084, '2026-11-12T13:15:57-03:00'),
  );

  it('guidi (formato bruto idêntico)', () => {
    const fixture = loadFixture('3084.guidi.json');
    const draw = adaptCaixaMegaSena(fixture.raw, {
      kind: 'fallback-comunitario',
      url: fixture.meta.url,
      fetchedAt: fixture.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('loteriascaixa-api (formato próprio)', () => {
    const fixture = loadFixture('3084.loteriascaixa.json');
    const draw = adaptCommunityMegaSena(fixture.raw, {
      kind: 'fallback-comunitario',
      url: fixture.meta.url,
      fetchedAt: fixture.meta.fetchedAt,
      verifiedOfficial: false,
    });
    // Campos essenciais idênticos (o espelho não tem cidade por campo/location completos).
    expect(draw.contest).toBe(3084);
    expect(draw.numbers).toEqual(base.numbers);
    expect(draw.prizes.map((p) => [p.tier, p.winners, p.prizeCents])).toEqual(
      base.prizes.map((p) => [p.tier, p.winners, p.prizeCents]),
    );
    expect(draw.accumulated).toBe(false);
    expect(draw.status).toBe('completo');
    expect(draw.drawDate).toBe('2026-11-10');
  });
});

describe('3080 (acumulado) e 2955 (Mega da Virada) — fixtures reais', () => {
  it('3080: acumulado com sena zerada é consistente', () => {
    const fixture = loadFixture('3080.caixa.json');
    const draw = adaptCaixaMegaSena(
      fixture.raw,
      caixaSource(fixture.meta.url, fixture.meta.fetchedAt),
    );
    expect(draw.accumulated).toBe(true);
    expect(draw.special).toBe(false);
    const sena = draw.prizes.find((p) => p.tier === 1);
    expect(sena?.winners).toBe(0);
    expect(sena?.prizeCents).toBe(0);
    expect(draw.status).toBe('completo');
  });

  it('2955: Mega da Virada 2025 é especial (P3: indicador 2 = especial)', () => {
    const fixture = loadFixture('2955.caixa.json');
    const draw = adaptCaixaMegaSena(
      fixture.raw,
      caixaSource(fixture.meta.url, fixture.meta.fetchedAt),
    );
    expect(draw.special).toBe(true);
    expect(draw.accumulated).toBe(false);
    expect(draw.contest).toBe(2955);
    // dataApuracao oficial da Virada 2025 (payload real): 01/01/2026.
    expect(draw.drawDate).toBe('2026-01-01');
    const sena = draw.prizes.find((p) => p.tier === 1);
    expect(sena?.winners).toBe(6);
  });
});

describe('rejeições (falha fechada — nada é gravado)', () => {
  const fixture = loadFixture('3084.caixa.json');

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(fixture.raw) as Record<string, unknown>);
  }

  it('campo USADO removido rejeita', () => {
    expect(() =>
      adaptCaixaMegaSena(
        mutate((p) => {
          delete p.listaDezenas;
          return p;
        }),
        caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('campo usado com tipo trocado rejeita', () => {
    expect(() =>
      adaptCaixaMegaSena(
        mutate((p) => ({ ...p, numero: '3084' })),
        caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('campo DESCONHECIDO extra é aceito (looseObject)', () => {
    const draw = adaptCaixaMegaSena(
      mutate((p) => ({ ...p, campoNovoDaCaixa: 'futuro' })),
      caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
    );
    expect(draw.contest).toBe(3084);
  });

  it('data inexistente no calendário (31/02) rejeita', () => {
    expect(() => brDateToIso('31/02/2026', 1996)).toThrow(ConsistencyError);
    expect(brDateToIso('10/11/2026', 1996)).toBe('2026-11-10');
  });

  it('P23: brDateToIso exige piso de ano por módulo (parâmetro obrigatório)', () => {
    // A Quina começa em 13/03/1994 (fixture F6 quina/1): o piso 1996 da Mega
    // quebraria a Quina — cada adapter passa o próprio piso.
    expect(brDateToIso('13/03/1994', 1994)).toBe('1994-03-13'); // piso da Quina
    expect(() => brDateToIso('13/03/1994', 1996)).toThrow(ConsistencyError); // piso da Mega
    expect(brDateToIso('02/10/1999', 1999)).toBe('1999-10-02'); // piso da Lotomania
  });

  it('data mais de 1 dia no futuro rejeita (now simulado)', () => {
    const draw = adaptCaixaMegaSena(
      fixture.raw,
      caixaSource(CAIXA_URL_3084, '2026-11-12T22:00:00-03:00'),
    );
    expect(() => assertDrawConsistency(draw, '2026-11-08T22:00:00-03:00')).toThrow(
      ConsistencyError,
    );
    expect(() => assertDrawConsistency(draw, '2026-11-10T22:00:00-03:00')).not.toThrow();
  });

  it('acumulado incoerente com winners da faixa 1 rejeita', () => {
    expect(() =>
      adaptCaixaMegaSena(
        mutate((p) => ({ ...p, acumulado: false })),
        caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
      ),
    ).not.toThrow(); // 3084 tem ganhador: acumulado=false é coerente
    const fixture3080 = loadFixture('3080.caixa.json');
    const raw3080 = structuredClone(fixture3080.raw) as Record<string, unknown>;
    expect(() =>
      adaptCaixaMegaSena(
        { ...raw3080, acumulado: false },
        caixaSource(fixture3080.meta.url, fixture3080.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('rateio PARCIAL desconhecido rejeita (P2: sem adivinhar campos)', () => {
    // Mistura faixa completa com faixa zerada: nem vazio nem todo-zerado.
    const mixed = mutate((p) => ({
      ...p,
      listaRateioPremio: [
        { faixa: 1, descricaoFaixa: '6 acertos', numeroDeGanhadores: 1, valorPremio: 100 },
        { faixa: 2, descricaoFaixa: '5 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
      ],
    }));
    expect(() =>
      adaptCaixaMegaSena(mixed, caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt)),
    ).toThrow(ConsistencyError);
  });

  it('rateio vazio OU totalmente zerado → parcial', () => {
    const empty = adaptCaixaMegaSena(
      mutate((p) => ({ ...p, listaRateioPremio: [] })),
      caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
    );
    expect(empty.status).toBe('parcial');
    expect(empty.prizes).toEqual([]);
    const zeroed = adaptCaixaMegaSena(
      mutate((p) => ({
        ...p,
        listaRateioPremio: [
          { faixa: 1, descricaoFaixa: '6 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
          { faixa: 2, descricaoFaixa: '5 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
          { faixa: 3, descricaoFaixa: '4 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
        ],
      })),
      caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
    );
    expect(zeroed.status).toBe('parcial');
  });

  it('drawOrder que não é permutação de numbers rejeita', () => {
    expect(() =>
      adaptCaixaMegaSena(
        mutate((p) => ({
          ...p,
          dezenasSorteadasOrdemSorteio: ['01', '02', '03', '04', '05', '06'],
        })),
        caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('concurso mais novo com data anterior rejeita (regra 3)', () => {
    const draw3084: DrawResult = {
      lottery: 'megasena',
      contest: 3084,
      drawDate: '2026-11-10',
      special: false,
      numbers: [6, 14, 22, 30, 31, 37],
      extra: null,
      prizes: [],
      accumulated: false,
      status: 'parcial',
      source: caixaSource(CAIXA_URL_3084, fixture.meta.fetchedAt),
    };
    const fake3090 = { ...draw3084, contest: 3090, drawDate: '2026-11-01' };
    expect(() => assertContestDateOrder(draw3084, fake3090)).toThrow(ConsistencyError);
    expect(() =>
      assertContestDateOrder(draw3084, { ...draw3084, contest: 3085, drawDate: '2026-11-12' }),
    ).not.toThrow();
  });
});

describe('normalização de textos e valores', () => {
  it('\\u0000 e espaços são removidos (sanitizeText)', () => {
    expect(sanitizeText('\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000', 100)).toBeUndefined();
    expect(sanitizeText('  ESPAÇO DA SORTE  ', 100)).toBe('ESPAÇO DA SORTE');
  });

  it('reaisToCents com o rateio real do 3084 (P6: sem erro de float)', () => {
    expect(reaisToCents(3287949.91)).toBe(328794991);
    expect(reaisToCents(28344.4)).toBe(2834440);
    expect(reaisToCents(518.66)).toBe(51866);
  });
});

describe('snapshot schema (docs/09 §1.3)', () => {
  it('DrawSchema valida o Draw do 3084; snapshot com draws em ordem', () => {
    const fixture = loadFixture('3084.caixa.json');
    const draw = adaptCaixaMegaSena(
      fixture.raw,
      caixaSource(fixture.meta.url, fixture.meta.fetchedAt, fixture.meta.sha256),
    );
    expect(DrawSchema.safeParse(draw).success).toBe(true);
    const snapshot = { schemaVersion: 1, lottery: 'megasena', draws: [draw] };
    expect(DrawSnapshotSchema.safeParse(snapshot).success).toBe(true);
    // Snapshot com lottery errada rejeita:
    expect(DrawSnapshotSchema.safeParse({ ...snapshot, lottery: 'quina' }).success).toBe(false);
  });
});

describe('schema do payload oficial', () => {
  it('CaixaMegaSenaPayloadSchema aceita a fixture bruta real', () => {
    const fixture = loadFixture('3084.caixa.json');
    expect(CaixaMegaSenaPayloadSchema.safeParse(fixture.raw).success).toBe(true);
  });
});

describe('cobertura adicional de rejeições (adapt-common e megasena/adapter)', () => {
  const f3084 = loadFixture('3084.caixa.json');
  const fCom = loadFixture('3084.loteriascaixa.json');

  it('rejeita formato de data inválido, mais de 2 casas decimais, texto não-string e zodBrief vazio', () => {
    expect(() => brDateToIso('2026-11-10', 1996)).toThrow(ConsistencyError);
    expect(sanitizeText(123, 10)).toBeUndefined();
    expect(() => reaisToCents(10.123)).toThrow(ConsistencyError);
    expect(zodBrief({})).toBe('payload inválido');
    expect(() => resolveHitTier('   ', megaRules)).toThrow(ConsistencyError);
  });

  it('assertDrawConsistency rejeita dezenas fora de ordem, data < minDate, data ilegível e faixas duplicadas', () => {
    const base = adaptCaixaMegaSena(
      f3084.raw,
      caixaSource(f3084.meta.url, f3084.meta.fetchedAt, f3084.meta.sha256),
    );
    expect(() =>
      assertDrawConsistency({ ...base, numbers: [37, 31, 30, 22, 14, 6] }, f3084.meta.fetchedAt),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertDrawConsistency({ ...base, drawDate: '1995-12-31' }, f3084.meta.fetchedAt),
    ).toThrow(ConsistencyError);
    expect(() => assertDrawConsistency(base, 'not-a-date')).toThrow(ConsistencyError);
    expect(() =>
      assertDrawConsistency(
        {
          ...base,
          prizes: [base.prizes[0]!, base.prizes[0]!, base.prizes[1]!],
        },
        f3084.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });

  it('assertDrawConsistency rejeita rateio completo sem faixa 2 e faixa 1 zerada sem acumulado/especial', () => {
    const base = adaptCaixaMegaSena(
      f3084.raw,
      caixaSource(f3084.meta.url, f3084.meta.fetchedAt, f3084.meta.sha256),
    );
    expect(() =>
      assertDrawConsistency(
        { ...base, prizes: base.prizes.filter((p) => p.tier !== 2) },
        f3084.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertDrawConsistency(
        {
          ...base,
          accumulated: false,
          special: false,
          prizes: base.prizes.map((p) => (p.tier === 1 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f3084.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });

  it('adaptCommunityMegaSena rejeita payload malformado e acumulou=false com sena zerada', () => {
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
      sha256: fCom.meta.sha256,
    };
    expect(() => adaptCommunityMegaSena({ concurso: 'bad' }, comSource)).toThrow(ConsistencyError);

    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    const premiacoes = (rawCom.premiacoes as Record<string, unknown>[]).map((p) =>
      p.faixa === 1 ? { ...p, ganhadores: 0, valorPremio: 0 } : p,
    );
    expect(() =>
      adaptCommunityMegaSena({ ...rawCom, acumulou: false, premiacoes }, comSource),
    ).toThrow(ConsistencyError);
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais)', () => {
  const f3084 = loadFixture('3084.caixa.json');
  const src = () => caixaSource(f3084.meta.url, f3084.meta.fetchedAt, f3084.meta.sha256);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f3084.raw) as Record<string, unknown>);
  }

  it('dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaMegaSena(f3084.raw, src()).nextDrawDate).toBe('2026-11-12');
    expect(
      adaptCaixaMegaSena(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaMegaSena(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaMegaSena(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const nulos = adaptCaixaMegaSena(
      mutate((p) => ({
        ...p,
        numeroConcursoProximo: null,
        valorEstimadoProximoConcurso: null,
      })),
      src(),
    );
    expect(nulos.nextContest).toBeUndefined();
    expect(nulos.nextEstimateCents).toBeUndefined();

    const ausentes = mutate((p) => {
      delete p.numeroConcursoProximo;
      delete p.valorEstimadoProximoConcurso;
      return p;
    });
    const semOpcionais = adaptCaixaMegaSena(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('acumulado divergente na 3080 (sena zerada): especial aceita true/false, normal rejeita false', () => {
    const f3080 = loadFixture('3080.caixa.json');
    const raw3080 = structuredClone(f3080.raw) as Record<string, unknown>;
    const src3080 = () => caixaSource(f3080.meta.url, f3080.meta.fetchedAt);

    expect(() => adaptCaixaMegaSena(raw3080, src3080())).not.toThrow();
    expect(() => adaptCaixaMegaSena({ ...raw3080, acumulado: false }, src3080())).toThrow(
      ConsistencyError,
    );
    expect(() =>
      adaptCaixaMegaSena({ ...raw3080, indicadorConcursoEspecial: 2, acumulado: true }, src3080()),
    ).not.toThrow();
    expect(() =>
      adaptCaixaMegaSena({ ...raw3080, indicadorConcursoEspecial: 2, acumulado: false }, src3080()),
    ).not.toThrow();
  });

  it('espelho: concursoEspecial com sena zerada aceita acumulou true/false', () => {
    const fCom = loadFixture('3084.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    const premiacoes = (raw.premiacoes as Record<string, unknown>[]).map((p) =>
      p.faixa === 1 ? { ...p, ganhadores: 0, valorPremio: 0 } : p,
    );
    for (const acumulou of [true, false]) {
      expect(() =>
        adaptCommunityMegaSena({ ...raw, concursoEspecial: true, acumulou, premiacoes }, comSource),
      ).not.toThrow();
    }
  });
});
