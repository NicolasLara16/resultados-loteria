/**
 * Testes do schema, adapter, consistência e snapshot da Lotofácil contra
 * FIXTURES REAIS (`tests/fixtures/lotofacil/`).
 *
 * Fixtures (capturadas na 3.1-A, URLs do docs/01):
 * - 3826.caixa.json         (F1, 10/11/2026, 3 ganhadores na faixa 1)
 * - 3826.guidi.json         (F2, espelho bruto idêntico)
 * - 3826.loteriascaixa.json (F3, espelho comunitário)
 * - 3769.caixa.json         (acumulado: 0 ganhadores na faixa 1)
 * - 3780.caixa.json         (Lotofácil da Independência 2026, especial=2)
 * - 3825.caixa.json         (1 ganhador na faixa 1)
 * - 1.caixa.json            (F6, 29/09/2003, piso 2003, 5 faixas)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import { ConsistencyError, brDateToIso } from '../../core/adapt-common';
import {
  adaptCaixaLotofacil,
  adaptCommunityLotofacil,
  assertLotofacilConsistency,
} from '../adapter';
import { LotofacilDrawSchema, LotofacilSnapshotSchema } from '../schema';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'lotofacil');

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

describe('fixtures reais da Lotofácil: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '3826.caixa.json',
      '3826.guidi.json',
      '3826.loteriascaixa.json',
      '3769.caixa.json',
      '3780.caixa.json',
      '3825.caixa.json',
      '1.caixa.json',
    ]) {
      const fixture = loadFixture(name);
      expect(sha256(fixture.body)).toBe(fixture.meta.sha256);
      expect(fixture.meta.httpStatus).toBe(200);
      expect(fixture.meta.url).toMatch(/^https:\/\//);
    }
  });
});

describe('adapter CAIXA — concurso 3826 (F1) e espelhos (F2/F3)', () => {
  const f3826 = loadFixture('3826.caixa.json');
  const base = adaptCaixaLotofacil(
    f3826.raw,
    caixaSource(f3826.meta.url, f3826.meta.fetchedAt, f3826.meta.sha256),
  );

  it('3826.caixa: 15 dezenas, data, 5 faixas em centavos e next concurso', () => {
    expect(base.lottery).toBe('lotofacil');
    expect(base.contest).toBe(3826);
    expect(base.drawDate).toBe('2026-11-10');
    expect(base.numbers).toEqual([1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 21, 22, 24, 25]);
    expect(base.drawOrder).toEqual([3, 15, 25, 22, 24, 21, 2, 18, 13, 5, 19, 8, 1, 9, 12]);
    expect(base.special).toBe(false);
    expect(base.accumulated).toBe(false);
    expect(base.status).toBe('completo');
    expect(base.nextContest).toBe(3827);
    expect(base.nextDrawDate).toBe('2026-11-11');
    expect(base.nextEstimateCents).toBe(200_000_000);
    expect(base.prizes).toEqual([
      { tier: 1, description: '15 acertos', winners: 3, prizeCents: 40818503 },
      { tier: 2, description: '14 acertos', winners: 355, prizeCents: 103324 },
      { tier: 3, description: '13 acertos', winners: 11132, prizeCents: 3500 },
      { tier: 4, description: '12 acertos', winners: 118233, prizeCents: 1400 },
      { tier: 5, description: '11 acertos', winners: 575335, prizeCents: 700 },
    ]);
  });

  it('3826.guidi (F2) produz o mesmo DrawResult (sem source)', () => {
    const fGuidi = loadFixture('3826.guidi.json');
    const draw = adaptCaixaLotofacil(fGuidi.raw, {
      kind: 'fallback-comunitario',
      url: fGuidi.meta.url,
      fetchedAt: fGuidi.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('3826.loteriascaixa (F3) produz o mesmo DrawResult nos campos de sorteio/rateio', () => {
    const fComm = loadFixture('3826.loteriascaixa.json');
    const draw = adaptCommunityLotofacil(fComm.raw, {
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

describe('fixtures 3769 (acumulado), 3780 (Independência), 3825 e 1 (2003)', () => {
  it('3769: acumulado com 0 ganhadores na faixa 1 é consistente (P22)', () => {
    const f = loadFixture('3769.caixa.json');
    const draw = adaptCaixaLotofacil(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(draw.contest).toBe(3769);
    expect(draw.accumulated).toBe(true);
    expect(draw.special).toBe(false);
    expect(draw.prizes[0]).toEqual({
      tier: 1,
      description: '15 acertos',
      winners: 0,
      prizeCents: 0,
    });
    expect(draw.winnerLocations).toBeUndefined();
  });

  it('3780: Independência 2026 (indicadorConcursoEspecial=2 → special=true)', () => {
    const f = loadFixture('3780.caixa.json');
    const draw = adaptCaixaLotofacil(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(draw.contest).toBe(3780);
    expect(draw.drawDate).toBe('2026-09-15');
    expect(draw.special).toBe(true);
    expect(draw.accumulated).toBe(false);
    expect(draw.numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 12, 15, 16, 17, 19, 21, 22, 23]);
    expect(draw.prizes[0]?.winners).toBe(72);
    // Vencedores com município vazio são descartados (P8).
    expect(draw.winnerLocations).toEqual([{ city: 'CANAL ELETRONICO', uf: '--', winners: 11 }]);
  });

  it('3825: concurso normal com 1 ganhador na faixa 1', () => {
    const f = loadFixture('3825.caixa.json');
    const draw = adaptCaixaLotofacil(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(draw.contest).toBe(3825);
    expect(draw.accumulated).toBe(false);
    expect(draw.special).toBe(false);
    expect(draw.prizes[0]).toEqual({
      tier: 1,
      description: '15 acertos',
      winners: 1,
      prizeCents: 162276840,
    });
    expect(draw.winnerLocations).toEqual([{ city: 'FRANCISCO BELTRAO', uf: 'PR', winners: 1 }]);
  });

  it('1 (F6, 29/09/2003): aceita piso 2003 (P23) e as 5 faixas', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaLotofacil(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(draw.contest).toBe(1);
    expect(draw.drawDate).toBe('2003-09-29');
    expect(draw.numbers).toEqual([2, 3, 5, 6, 9, 10, 11, 13, 14, 16, 18, 20, 23, 24, 25]);
    expect(draw.prizes).toHaveLength(5);
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('tier pelo número de ACERTOS de descricaoFaixa (nunca pelo faixa cru)', () => {
  const f3826 = loadFixture('3826.caixa.json');
  const src = () => caixaSource(f3826.meta.url, f3826.meta.fetchedAt);

  it('faixas embaralhadas no payload ainda mapeiam 15 acertos → tier 1 … 11 → tier 5', () => {
    const raw = structuredClone(f3826.raw) as Record<string, unknown>;
    const faixas = raw.listaRateioPremio as Record<string, unknown>[];
    raw.listaRateioPremio = faixas.map((r, i) => ({ ...r, faixa: 10 - i }));
    const draw = adaptCaixaLotofacil(raw, src());
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5]);
  });

  it('rótulo desconhecido rejeita (falha fechada)', () => {
    const raw = structuredClone(f3826.raw) as Record<string, unknown>;
    raw.listaRateioPremio = [
      { faixa: 1, descricaoFaixa: '16 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
    ];
    expect(() => adaptCaixaLotofacil(raw, src())).toThrow(ConsistencyError);

    raw.listaRateioPremio = [
      { faixa: 5, descricaoFaixa: '11 acertos ou mais', numeroDeGanhadores: 1, valorPremio: 5 },
    ];
    expect(() => adaptCaixaLotofacil(raw, src())).toThrow(ConsistencyError);
  });
});

describe('rejeições (falha fechada)', () => {
  const f3826 = loadFixture('3826.caixa.json');
  const src = () => caixaSource(f3826.meta.url, f3826.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f3826.raw) as Record<string, unknown>);
  }

  it('data anterior a 2003 rejeita (P23)', () => {
    expect(() => brDateToIso('31/12/2002', 2003)).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaLotofacil(
        mutate((p) => ({ ...p, dataApuracao: '31/12/2002' })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('dezena fora de 1–25, repetida ou quantidade != 15 rejeita', () => {
    expect(() =>
      adaptCaixaLotofacil(
        mutate((p) => ({
          ...p,
          listaDezenas: [
            '00',
            '02',
            '03',
            '05',
            '08',
            '09',
            '12',
            '13',
            '15',
            '18',
            '19',
            '21',
            '22',
            '24',
            '25',
          ],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaLotofacil(
        mutate((p) => ({
          ...p,
          listaDezenas: [
            '01',
            '02',
            '03',
            '05',
            '08',
            '09',
            '12',
            '13',
            '15',
            '18',
            '19',
            '21',
            '22',
            '24',
            '26',
          ],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaLotofacil(
        mutate((p) => ({
          ...p,
          listaDezenas: [
            '01',
            '01',
            '03',
            '05',
            '08',
            '09',
            '12',
            '13',
            '15',
            '18',
            '19',
            '21',
            '22',
            '24',
            '25',
          ],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaLotofacil(
        mutate((p) => ({ ...p, listaDezenas: (p.listaDezenas as string[]).slice(0, 14) })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('rateio parcial desconhecido e rateio completo incompleto rejeitam em assertLotofacilConsistency', () => {
    const draw = adaptCaixaLotofacil(f3826.raw, src());

    expect(() =>
      assertLotofacilConsistency({ ...draw, status: 'parcial' }, f3826.meta.fetchedAt),
    ).toThrow(ConsistencyError);

    expect(() =>
      assertLotofacilConsistency(
        { ...draw, prizes: draw.prizes.filter((p) => p.tier !== 3) },
        f3826.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertLotofacilConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 2 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f3826.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertLotofacilConsistency(
        {
          ...draw,
          accumulated: false,
          special: false,
          prizes: draw.prizes.map((p) => (p.tier === 1 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f3826.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });

  it('payload CAIXA com acumulado=false quando faixa 1 tem 0 ganhadores rejeita', () => {
    expect(() =>
      adaptCaixaLotofacil(
        mutate((p) => ({ ...p, acumulado: false })),
        src(),
      ),
    ).not.toThrow(); // 3826 tem ganhador: acumulado=false é coerente
    const f3769 = loadFixture('3769.caixa.json');
    const raw3769 = structuredClone(f3769.raw) as Record<string, unknown>;
    expect(() =>
      adaptCaixaLotofacil(
        { ...raw3769, acumulado: false },
        caixaSource(f3769.meta.url, f3769.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais)', () => {
  const f3826 = loadFixture('3826.caixa.json');
  const src = () => caixaSource(f3826.meta.url, f3826.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f3826.raw) as Record<string, unknown>);
  }

  it('dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaLotofacil(f3826.raw, src()).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCaixaLotofacil(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaLotofacil(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaLotofacil(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const nulos = adaptCaixaLotofacil(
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
    const semOpcionais = adaptCaixaLotofacil(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('acumulado divergente em concurso especial (faixa 1 zerada): aceita true/false', () => {
    const f3769 = loadFixture('3769.caixa.json');
    const raw = structuredClone(f3769.raw) as Record<string, unknown>;
    const src3769 = () => caixaSource(f3769.meta.url, f3769.meta.fetchedAt);
    expect(() =>
      adaptCaixaLotofacil({ ...raw, indicadorConcursoEspecial: 2, acumulado: true }, src3769()),
    ).not.toThrow();
    expect(() =>
      adaptCaixaLotofacil({ ...raw, indicadorConcursoEspecial: 2, acumulado: false }, src3769()),
    ).not.toThrow();
  });

  it('espelho malformado e concursoEspecial com faixa 1 zerada', () => {
    const fCom = loadFixture('3826.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    expect(() => adaptCommunityLotofacil({ concurso: 'x' }, comSource)).toThrow(ConsistencyError);

    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    const premiacoes = (raw.premiacoes as Record<string, unknown>[]).map((p) =>
      p.faixa === 1 ? { ...p, ganhadores: 0, valorPremio: 0 } : p,
    );
    expect(() =>
      adaptCommunityLotofacil({ ...raw, acumulou: false, premiacoes }, comSource),
    ).toThrow(ConsistencyError);
    for (const acumulou of [true, false]) {
      expect(() =>
        adaptCommunityLotofacil(
          { ...raw, concursoEspecial: true, acumulou, premiacoes },
          comSource,
        ),
      ).not.toThrow();
    }
  });
});

describe('espelho: opcionais do próximo concurso e rateio parcial (ramos reais)', () => {
  const fCom = loadFixture('3826.loteriascaixa.json');
  const comSource: DrawSource = {
    kind: 'fallback-comunitario',
    verifiedOfficial: false,
    url: fCom.meta.url,
    fetchedAt: fCom.meta.fetchedAt,
  };

  it('dataProximoConcurso vazia/nula, proximoConcurso e estimativa nulos → undefined', () => {
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    const vazia = adaptCommunityLotofacil(
      {
        ...raw,
        dataProximoConcurso: '',
        proximoConcurso: null,
        valorEstimadoProximoConcurso: null,
      },
      comSource,
    );
    expect(vazia.nextDrawDate).toBeUndefined();
    expect(vazia.nextContest).toBeUndefined();
    expect(vazia.nextEstimateCents).toBeUndefined();

    const nula = adaptCommunityLotofacil({ ...raw, dataProximoConcurso: null }, comSource);
    expect(nula.nextDrawDate).toBeUndefined();

    const ausente = structuredClone(raw) as Record<string, unknown>;
    delete ausente.dataProximoConcurso;
    delete ausente.proximoConcurso;
    delete ausente.valorEstimadoProximoConcurso;
    const sem = adaptCommunityLotofacil(ausente, comSource);
    expect(sem.nextDrawDate).toBeUndefined();
    expect(sem.nextContest).toBeUndefined();
    expect(sem.nextEstimateCents).toBeUndefined();
  });

  it('rateio totalmente zerado → status parcial e prizes vazios (formato conhecido)', () => {
    const f = loadFixture('3826.caixa.json');
    const raw = structuredClone(f.raw) as Record<string, unknown>;
    const faixas = (raw.listaRateioPremio as Record<string, unknown>[]).map((r) => ({
      ...r,
      numeroDeGanhadores: 0,
      valorPremio: 0,
    }));
    const draw = adaptCaixaLotofacil(
      { ...raw, listaRateioPremio: faixas },
      caixaSource(f.meta.url, f.meta.fetchedAt),
    );
    expect(draw.status).toBe('parcial');
    expect(draw.prizes).toEqual([]);
  });
});

describe('snapshot (D23)', () => {
  it('DrawSchema e LotofacilSnapshotSchema validam o 3826; lottery divergente rejeita', () => {
    const f = loadFixture('3826.caixa.json');
    const draw = adaptCaixaLotofacil(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(LotofacilDrawSchema.safeParse(draw).success).toBe(true);
    const snapshot = { schemaVersion: 1, lottery: 'lotofacil', draws: [draw] };
    expect(LotofacilSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(LotofacilSnapshotSchema.safeParse({ ...snapshot, lottery: 'quina' }).success).toBe(
      false,
    );
  });
});
