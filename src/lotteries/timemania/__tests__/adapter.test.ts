/**
 * Testes do schema, adapter e consistência da Timemania contra FIXTURES
 * REAIS (`tests/fixtures/timemania/`).
 *
 * Fixtures (capturadas na 3.2-2, URLs do docs/01):
 * - 2466.caixa.json         (F1, 10/11/2026, time "GUARANI          /SP",
 *                            ACUMULADO: 0 ganhadores na faixa 1)
 * - 2466.guidi.json         (F2, espelho bruto idêntico)
 * - 2466.loteriascaixa.json (F3, espelho comunitário, timeCoracao "GUARANI /SP")
 * - 1.caixa.json            (F6, 01/03/2008, time "PALMAS/TO", 6 faixas)
 * - ultimo.caixa.json       (2468, 15/11/2026, time "REMO             /PA")
 * (F4 não se aplica: 2466 já é acumulado; F5 não se aplica: a Timemania não
 * tem concurso especial conhecido; F7 (lista de times) é PENDÊNCIA.)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import { ConsistencyError, brDateToIso } from '../../core/adapt-common';
import {
  adaptCaixaTimemania,
  adaptCommunityTimemania,
  assertTimemaniaConsistency,
  resolveTimemaniaTier,
  teamExtraFromLabel,
} from '../adapter';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'timemania');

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

function withoutSource(draw: DrawResult): Omit<DrawResult, 'source'> {
  const copy = { ...draw };
  delete (copy as Partial<DrawResult>).source;
  return copy;
}

function caixaSource(url: string, fetchedAt: string, sha?: string): DrawSource {
  return { kind: 'caixa-oficial', url, fetchedAt, verifiedOfficial: true, sha256: sha };
}

describe('fixtures reais da Timemania: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '2466.caixa.json',
      '2466.guidi.json',
      '2466.loteriascaixa.json',
      '1.caixa.json',
      'ultimo.caixa.json',
    ]) {
      const fixture = loadFixture(name);
      expect(sha256(fixture.body)).toBe(fixture.meta.sha256);
      expect(fixture.meta.httpStatus).toBe(200);
      expect(fixture.meta.url).toMatch(/^https:\/\//);
    }
  });
});

describe('adapter CAIXA — concurso 2466 (F1) e espelhos (F2/F3)', () => {
  const f2466 = loadFixture('2466.caixa.json');
  const base = adaptCaixaTimemania(
    f2466.raw,
    caixaSource(f2466.meta.url, f2466.meta.fetchedAt, f2466.meta.sha256),
  );

  it('2466.caixa: dezenas, time normalizado com id 0 (P15/F7), 6 faixas e acumulado', () => {
    expect(base.lottery).toBe('timemania');
    expect(base.contest).toBe(2466);
    expect(base.drawDate).toBe('2026-11-10');
    expect(base.numbers).toEqual([16, 17, 48, 49, 53, 56, 64]);
    expect(base.drawOrder).toEqual([53, 64, 56, 17, 48, 16, 49]);
    expect(base.special).toBe(false);
    expect(base.accumulated).toBe(true);
    expect(base.status).toBe('completo');
    // P15/F7: rótulo real com espaços internos colapsados; id 0 = sem mapeamento.
    expect(base.extra).toEqual({ kind: 'team', id: 0, label: 'GUARANI /SP' });
    expect(base.prizes).toEqual([
      { tier: 1, description: '7 acertos', winners: 0, prizeCents: 0 },
      { tier: 2, description: '6 acertos', winners: 6, prizeCents: 3904025 },
      { tier: 3, description: '5 acertos', winners: 203, prizeCents: 164842 },
      { tier: 4, description: '4 acertos', winners: 3809, prizeCents: 1050 },
      { tier: 5, description: '3 acertos', winners: 37487, prizeCents: 350 },
      { tier: 6, description: 'Time do Coração', winners: 10372, prizeCents: 850 },
    ]);
    expect(base.nextContest).toBe(2467);
    expect(base.nextDrawDate).toBe('2026-11-12');
    expect(base.nextEstimateCents).toBe(2_700_000_000);
  });

  it('2466.guidi (F2) produz o mesmo DrawResult (sem source)', () => {
    const fGuidi = loadFixture('2466.guidi.json');
    const draw = adaptCaixaTimemania(fGuidi.raw, {
      kind: 'fallback-comunitario',
      url: fGuidi.meta.url,
      fetchedAt: fGuidi.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('2466.loteriascaixa (F3) produz o mesmo DrawResult nos campos de sorteio/rateio', () => {
    const fComm = loadFixture('2466.loteriascaixa.json');
    const draw = adaptCommunityTimemania(fComm.raw, {
      kind: 'fallback-comunitario',
      url: fComm.meta.url,
      fetchedAt: fComm.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(draw.lottery).toBe(base.lottery);
    expect(draw.contest).toBe(base.contest);
    expect(draw.drawDate).toBe(base.drawDate);
    expect(draw.numbers).toEqual(base.numbers);
    expect(draw.drawOrder).toEqual(base.drawOrder);
    expect(draw.extra).toEqual(base.extra); // timeCoracao "GUARANI /SP"
    expect(draw.prizes).toEqual(base.prizes);
    expect(draw.accumulated).toBe(base.accumulated);
    expect(draw.special).toBe(base.special);
    expect(draw.status).toBe(base.status);
    expect(draw.nextContest).toBe(base.nextContest);
    expect(draw.nextDrawDate).toBe(base.nextDrawDate);
    expect(draw.nextEstimateCents).toBe(base.nextEstimateCents);
  });
});

describe('fixtures 1 (F6, 2008) e 2468 (ultimo)', () => {
  it('1 (F6, 01/03/2008): piso 2008, 6 faixas e time "PALMAS/TO"', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaTimemania(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(1);
    expect(draw.drawDate).toBe('2008-03-01');
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 6]); // P16 por fixture
    expect(draw.extra).toEqual({ kind: 'team', id: 0, label: 'PALMAS/TO' });
    expect(draw.accumulated).toBe(true); // faixa 1 sem ganhadores
  });

  it('2468 (ultimo, 15/11/2026): time "REMO /PA" (espaços internos colapsados)', () => {
    const f = loadFixture('ultimo.caixa.json');
    const draw = adaptCaixaTimemania(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(2468);
    expect(draw.extra).toEqual({ kind: 'team', id: 0, label: 'REMO /PA' });
    expect(draw.accumulated).toBe(true);
  });
});

describe('rejeições (falha fechada)', () => {
  const f2466 = loadFixture('2466.caixa.json');

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f2466.raw) as Record<string, unknown>);
  }

  function src(): DrawSource {
    return caixaSource(f2466.meta.url, f2466.meta.fetchedAt);
  }

  it('data anterior a 2008 rejeita (piso do concurso 1, P23)', () => {
    expect(() => brDateToIso('29/02/2007', 2008)).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, dataApuracao: '29/02/2007' })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('faixa desconhecida rejeita (mapeamento pelos ACERTOS de descricaoFaixa, nunca pelo faixa cru)', () => {
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({
          ...p,
          listaRateioPremio: [
            { faixa: 1, descricaoFaixa: '2 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
          ],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() => resolveTimemaniaTier('Time qualquer')).toThrow(ConsistencyError);
    // Trocando o número cru da faixa NÃO muda o tier (6 acertos continua tier 2):
    const trocado = adaptCaixaTimemania(
      mutate((p) => ({
        ...p,
        listaRateioPremio: (p.listaRateioPremio as Array<Record<string, unknown>>).map((r) =>
          (r as { descricaoFaixa: string }).descricaoFaixa === '6 acertos'
            ? { ...(r as object), faixa: 9 }
            : r,
        ),
      })),
      src(),
    );
    expect(trocado.prizes.find((p) => p.tier === 2)?.winners).toBe(6);
  });

  it('dezena fora de 1–80, repetida ou quantidade ≠ 7 rejeita', () => {
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, listaDezenas: ['00', '17', '48', '49', '53', '56', '64'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, listaDezenas: ['81', '17', '48', '49', '53', '56', '64'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, listaDezenas: ['16', '16', '48', '49', '53', '56', '64'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, listaDezenas: ['16', '17', '48', '49', '53', '56'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, listaDezenas: ['01', '16', '17', '48', '49', '53', '56', '64'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('Time do Coração ausente rejeita; normalização do rótulo (P15/F7)', () => {
    const nulo = mutate((p) => ({ ...p, nomeTimeCoracaoMesSorte: '\u0000\u0000\u0000\u0000' }));
    expect(() => adaptCaixaTimemania(nulo, src())).toThrow(ConsistencyError);
    expect(teamExtraFromLabel('REMO             /PA')).toEqual({ id: 0, label: 'REMO /PA' });
    expect(teamExtraFromLabel('PALMAS/TO')).toEqual({ id: 0, label: 'PALMAS/TO' });
    expect(() => teamExtraFromLabel(null)).toThrow(ConsistencyError);
  });

  it('rateio completo sem faixa, faixa >=2 zerada e faixa 1 zerada sem acumulado rejeitam', () => {
    const draw = adaptCaixaTimemania(f2466.raw, src());
    expect(() =>
      assertTimemaniaConsistency(
        { ...draw, prizes: draw.prizes.filter((p) => p.tier !== 6) },
        f2466.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertTimemaniaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 2 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f2466.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // Faixa do Time (tier 6) PODE ter 0 ganhadores (não é heurística):
    expect(() =>
      assertTimemaniaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) =>
            p.tier === 6 ? { ...p, winners: 0, prizeCents: 850 } : p,
          ),
        },
        f2466.meta.fetchedAt,
      ),
    ).not.toThrow();
    // Faixa 1 zerada com accumulated=false rejeita:
    expect(() =>
      assertTimemaniaConsistency(
        { ...draw, accumulated: false, special: false },
        f2466.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // id de time fora de 0–80 rejeita:
    expect(() =>
      assertTimemaniaConsistency(
        { ...draw, extra: { kind: 'team', id: 81, label: 'X' } },
        f2466.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });

  it('acumulado divergente (2466) e espelho comunitário inválido rejeitam', () => {
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, acumulado: false })),
        src(),
      ),
    ).toThrow(ConsistencyError);

    const fCom = loadFixture('2466.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    expect(() => adaptCommunityTimemania({ concurso: 'x' }, comSource)).toThrow(ConsistencyError);
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(() => adaptCommunityTimemania({ ...rawCom, timeCoracao: null }, comSource)).toThrow(
      ConsistencyError,
    );
    expect(() => adaptCommunityTimemania({ ...rawCom, acumulou: false }, comSource)).toThrow(
      ConsistencyError,
    );
  });

  it('rateio parcial desconhecido rejeita em assertTimemaniaConsistency', () => {
    const draw = adaptCaixaTimemania(f2466.raw, src());
    expect(() =>
      assertTimemaniaConsistency({ ...draw, status: 'parcial' }, f2466.meta.fetchedAt),
    ).toThrow(ConsistencyError);
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais) — timemania', () => {
  const f2466 = loadFixture('2466.caixa.json');
  const src = () => caixaSource(f2466.meta.url, f2466.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f2466.raw) as Record<string, unknown>);
  }

  it('caixa: dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaTimemania(f2466.raw, src()).nextDrawDate).toBe('2026-11-12');
    expect(
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaTimemania(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('caixa: numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const base = adaptCaixaTimemania(f2466.raw, src());
    expect(base.nextContest).toBe(2467);
    expect(base.nextEstimateCents).toBe(2_700_000_000);
    const nulos = adaptCaixaTimemania(
      mutate((p) => ({ ...p, numeroConcursoProximo: null, valorEstimadoProximoConcurso: null })),
      src(),
    );
    expect(nulos.nextContest).toBeUndefined();
    expect(nulos.nextEstimateCents).toBeUndefined();
    const ausentes = mutate((p) => {
      delete p.numeroConcursoProximo;
      delete p.valorEstimadoProximoConcurso;
      return p;
    });
    const semOpcionais = adaptCaixaTimemania(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('community: mesmos ramos de opcionais do próximo concurso', () => {
    const fCom = loadFixture('2466.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(adaptCommunityTimemania(raw, comSource).nextDrawDate).toBe('2026-11-12');
    expect(
      adaptCommunityTimemania({ ...raw, dataProximoConcurso: '' }, comSource).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCommunityTimemania({ ...raw, dataProximoConcurso: null }, comSource).nextDrawDate,
    ).toBeUndefined();
    const nulos = adaptCommunityTimemania(
      { ...raw, proximoConcurso: null, valorEstimadoProximoConcurso: null },
      comSource,
    );
    expect(nulos.nextContest).toBeUndefined();
    expect(nulos.nextEstimateCents).toBeUndefined();
    const semOpcionais = { ...raw };
    delete semOpcionais.proximoConcurso;
    delete semOpcionais.valorEstimadoProximoConcurso;
    const out = adaptCommunityTimemania(semOpcionais, comSource);
    expect(out.nextContest).toBeUndefined();
    expect(out.nextEstimateCents).toBeUndefined();
  });

  it('faixa 1 zerada exige acumulado=true; especial aceita o payload; extra null rejeita no assert', () => {
    // Não-especial: 2466 tem a faixa 1 zerada e acumulado=true; false → rejeita.
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, acumulado: false })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    // Especial: aceita os dois sentidos do próprio payload (P18).
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2 })),
        src(),
      ),
    ).not.toThrow();
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2, acumulado: false })),
        src(),
      ),
    ).not.toThrow();
    expect(() =>
      adaptCaixaTimemania(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2, acumulado: true })),
        src(),
      ),
    ).not.toThrow();

    // Community: mesmos ramos de especial.
    const fCom = loadFixture('2466.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(() =>
      adaptCommunityTimemania({ ...rawCom, concursoEspecial: true, acumulou: false }, comSource),
    ).not.toThrow();
    expect(() =>
      adaptCommunityTimemania({ ...rawCom, concursoEspecial: true, acumulou: true }, comSource),
    ).not.toThrow();

    // extra null passa no schema (nullable) e rejeita na consistência:
    const draw = adaptCaixaTimemania(f2466.raw, src());
    expect(() =>
      assertTimemaniaConsistency({ ...draw, extra: null }, f2466.meta.fetchedAt),
    ).toThrow(ConsistencyError);
  });
});
