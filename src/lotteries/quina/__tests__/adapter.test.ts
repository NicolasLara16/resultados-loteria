/**
 * Testes do schema, adapter, consistência, snapshot e CLI da Quina contra
 * FIXTURES REAIS (`tests/fixtures/quina/`).
 *
 * Fixtures (capturadas na 3.1-A, URLs do docs/01):
 * - 7164.caixa.json         (F1, 10/11/2026, acumulado: 0 ganhadores na Quina)
 * - 7164.guidi.json         (F2, espelho bruto idêntico)
 * - 7164.loteriascaixa.json (F3, espelho comunitário)
 * - 7043.caixa.json         (F4, 05/06/2026, normal com 1 ganhador)
 * - 7051.caixa.json         (F5, 28/06/2026, Quina de São João, especial=2)
 * - 1.caixa.json            (F6, 13/03/1994, 3 faixas apenas — sem Duque)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import { ConsistencyError, brDateToIso } from '../../core/adapt-common';
import { adaptCaixaQuina, adaptCommunityQuina, assertQuinaConsistency } from '../adapter';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'quina');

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

describe('fixtures reais da Quina: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '7164.caixa.json',
      '7164.guidi.json',
      '7164.loteriascaixa.json',
      '7043.caixa.json',
      '7051.caixa.json',
      '1.caixa.json',
    ]) {
      const fixture = loadFixture(name);
      expect(sha256(fixture.body)).toBe(fixture.meta.sha256);
      expect(fixture.meta.httpStatus).toBe(200);
      expect(fixture.meta.url).toMatch(/^https:\/\//);
    }
  });
});

describe('adapter CAIXA — concurso 7164 (F1) e espelhos (F2/F3)', () => {
  const f7164 = loadFixture('7164.caixa.json');
  const base = adaptCaixaQuina(
    f7164.raw,
    caixaSource(f7164.meta.url, f7164.meta.fetchedAt, f7164.meta.sha256),
  );

  it('7164.caixa: dezenas, data, acumulado (P22) e 4 faixas em centavos', () => {
    expect(base.lottery).toBe('quina');
    expect(base.contest).toBe(7164);
    expect(base.drawDate).toBe('2026-11-10');
    expect(base.numbers).toEqual([26, 30, 50, 62, 65]);
    expect(base.drawOrder).toEqual([65, 50, 26, 30, 62]);
    expect(base.special).toBe(false);
    expect(base.accumulated).toBe(true);
    expect(base.status).toBe('completo');
    expect(base.prizes).toEqual([
      { tier: 1, description: '5 acertos', winners: 0, prizeCents: 0 },
      { tier: 2, description: '4 acertos', winners: 37, prizeCents: 996884 },
      { tier: 3, description: '3 acertos', winners: 2180, prizeCents: 16113 },
      { tier: 4, description: '2 acertos', winners: 61224, prizeCents: 573 },
    ]);
  });

  it('7164.guidi (F2) produz o mesmo DrawResult (sem source)', () => {
    const fGuidi = loadFixture('7164.guidi.json');
    const draw = adaptCaixaQuina(fGuidi.raw, {
      kind: 'fallback-comunitario',
      url: fGuidi.meta.url,
      fetchedAt: fGuidi.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('7164.loteriascaixa (F3) produz o mesmo DrawResult nos campos de sorteio/rateio', () => {
    const fComm = loadFixture('7164.loteriascaixa.json');
    const draw = adaptCommunityQuina(fComm.raw, {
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
    expect(draw.prizes).toEqual(base.prizes);
    expect(draw.accumulated).toBe(base.accumulated);
    expect(draw.special).toBe(base.special);
    expect(draw.status).toBe(base.status);
    expect(draw.nextContest).toBe(base.nextContest);
    expect(draw.nextDrawDate).toBe(base.nextDrawDate);
    expect(draw.nextEstimateCents).toBe(base.nextEstimateCents);
  });
});

describe('fixtures 7043 (F4), 7051 (F5 São João) e 1 (F6, 1994)', () => {
  it('7043 (F4): concurso normal com 1 ganhador na Quina', () => {
    const f = loadFixture('7043.caixa.json');
    const draw = adaptCaixaQuina(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256));
    expect(draw.contest).toBe(7043);
    expect(draw.accumulated).toBe(false);
    expect(draw.special).toBe(false);
    expect(draw.prizes[0]).toEqual({
      tier: 1,
      description: '5 acertos',
      winners: 1,
      prizeCents: 1931129198,
    });
    expect(draw.winnerLocations).toEqual([{ city: 'CARIACICA', uf: 'ES', winners: 1 }]);
  });

  it('7051 (F5): Quina de São João 2026 (indicadorConcursoEspecial=2 → special=true)', () => {
    const f = loadFixture('7051.caixa.json');
    const draw = adaptCaixaQuina(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256));
    expect(draw.contest).toBe(7051);
    expect(draw.drawDate).toBe('2026-06-28');
    expect(draw.special).toBe(true);
    expect(draw.accumulated).toBe(false);
    expect(draw.numbers).toEqual([19, 32, 50, 73, 75]);
    expect(draw.prizes[0]?.winners).toBe(9);
  });

  it('1 (F6, 13/03/1994): aceita piso 1994 (P23) e 3 faixas sem Duque (sem inventar 0)', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaQuina(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256));
    expect(draw.contest).toBe(1);
    expect(draw.drawDate).toBe('1994-03-13');
    expect(draw.numbers).toEqual([25, 45, 60, 76, 79]);
    expect(draw.prizes).toHaveLength(3);
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3]);
    expect(draw.nextDrawDate).toBeUndefined();
  });
});

describe('rejeições (falha fechada)', () => {
  const f7164 = loadFixture('7164.caixa.json');

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f7164.raw) as Record<string, unknown>);
  }

  it('data anterior a 1994 rejeita (P23)', () => {
    expect(() => brDateToIso('31/12/1993', 1994)).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, dataApuracao: '31/12/1993' })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('faixa desconhecida rejeita (mapeamento por descricaoFaixa, nunca por faixa cru)', () => {
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({
          ...p,
          listaRateioPremio: [
            { faixa: 1, descricaoFaixa: '6 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
          ],
        })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({
          ...p,
          listaRateioPremio: [
            { faixa: 4, descricaoFaixa: 'Duque especial', numeroDeGanhadores: 1, valorPremio: 5 },
          ],
        })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('dezena fora de 1–80, repetida ou quantidade ≠ 5 rejeita', () => {
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, listaDezenas: ['00', '30', '50', '62', '65'] })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, listaDezenas: ['26', '30', '50', '62', '81'] })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, listaDezenas: ['26', '26', '50', '62', '65'] })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, listaDezenas: ['26', '30', '50', '62'] })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, listaDezenas: ['10', '26', '30', '50', '62', '65'] })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });

  it('rateio parcial desconhecido rejeita em assertQuinaConsistency', () => {
    const draw = adaptCaixaQuina(f7164.raw, caixaSource(f7164.meta.url, f7164.meta.fetchedAt));
    expect(() =>
      assertQuinaConsistency({ ...draw, status: 'parcial' }, f7164.meta.fetchedAt),
    ).toThrow(ConsistencyError);
  });

  it('rejeita rateio completo sem faixa 2, faixa >=2 zerada, faixa 1 zerada sem acumulado e community inválido', () => {
    const draw = adaptCaixaQuina(f7164.raw, caixaSource(f7164.meta.url, f7164.meta.fetchedAt));

    // Sem faixa 2 (Quadra)
    expect(() =>
      assertQuinaConsistency(
        { ...draw, prizes: draw.prizes.filter((p) => p.tier !== 2) },
        f7164.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);

    // Faixa 2 com winners=0
    expect(() =>
      assertQuinaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 2 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f7164.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);

    // Faixa 1 zerada com accumulated=false e special=false
    expect(() =>
      assertQuinaConsistency({ ...draw, accumulated: false, special: false }, f7164.meta.fetchedAt),
    ).toThrow(ConsistencyError);

    // Payload CAIXA com acumulado=false quando faixa 1 tem 0 ganhadores e não é especial
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, acumulado: false })),
        caixaSource(f7164.meta.url, f7164.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    // Community malformado e acumulou=false com faixa 1 zerada
    const fCom = loadFixture('7164.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
      sha256: fCom.meta.sha256,
    };
    expect(() => adaptCommunityQuina({ concurso: 'x' }, comSource)).toThrow(ConsistencyError);
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(() => adaptCommunityQuina({ ...rawCom, acumulou: false }, comSource)).toThrow(
      ConsistencyError,
    );
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais)', () => {
  const f7164 = loadFixture('7164.caixa.json');
  const src = () => caixaSource(f7164.meta.url, f7164.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f7164.raw) as Record<string, unknown>);
  }

  it('dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaQuina(f7164.raw, src()).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCaixaQuina(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaQuina(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaQuina(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const base = adaptCaixaQuina(f7164.raw, src());
    expect(base.nextContest).toBe(7165);
    expect(base.nextEstimateCents).toBe(900_000_000);

    const nulos = adaptCaixaQuina(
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
    const semOpcionais = adaptCaixaQuina(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('acumulado divergente em concurso especial (faixa 1 zerada): aceita acumulado true/false', () => {
    // Não-especial com faixa 1 zerada exige acumulado=true.
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, acumulado: false })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    // Especial (São João) aceita o valor do próprio payload nos dois sentidos.
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2, acumulado: true })),
        src(),
      ),
    ).not.toThrow();
    expect(() =>
      adaptCaixaQuina(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2, acumulado: false })),
        src(),
      ),
    ).not.toThrow();
  });

  it('espelho: concursoEspecial com faixa 1 zerada aceita acumulou true/false', () => {
    const fCom = loadFixture('7164.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    for (const acumulou of [true, false]) {
      expect(() =>
        adaptCommunityQuina({ ...raw, concursoEspecial: true, acumulou }, comSource),
      ).not.toThrow();
    }
  });
});
