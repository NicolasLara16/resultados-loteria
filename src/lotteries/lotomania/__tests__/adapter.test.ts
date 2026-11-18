/**
 * Testes do schema, adapter, consistência e snapshot da Lotomania contra
 * FIXTURES REAIS (`tests/fixtures/lotomania/`).
 *
 * Fixtures (capturadas na 3.1-A, URLs do docs/01):
 * - 2997.caixa.json         (F1, 09/11/2026, 7 faixas: 20–15 + "0 acertos" na faixa 7)
 * - 2997.guidi.json         (F2, espelho bruto idêntico)
 * - 2997.loteriascaixa.json (F3, espelho comunitário)
 * - 1.caixa.json            (F6, 02/10/1999, 6 faixas: zerado na FAIXA 6,
 *                            dezena "00" presente — D13: 0 no domínio)
 *
 * P14/P16: o tier vem da QUANTIDADE de acertos de `descricaoFaixa`, nunca do
 * número `faixa` cru (o zerado muda de faixa conforme a época).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import { ConsistencyError, brDateToIso } from '../../core/adapt-common';
import {
  adaptCaixaLotomania,
  adaptCommunityLotomania,
  assertLotomaniaConsistency,
} from '../adapter';
import { LotomaniaDrawSchema, LotomaniaSnapshotSchema } from '../schema';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'lotomania');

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

describe('fixtures reais da Lotomania: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '2997.caixa.json',
      '2997.guidi.json',
      '2997.loteriascaixa.json',
      '1.caixa.json',
    ]) {
      const fixture = loadFixture(name);
      expect(sha256(fixture.body)).toBe(fixture.meta.sha256);
      expect(fixture.meta.httpStatus).toBe(200);
      expect(fixture.meta.url).toMatch(/^https:\/\//);
    }
  });
});

describe('adapter CAIXA — concurso 2997 (F1) e espelhos (F2/F3)', () => {
  const f2997 = loadFixture('2997.caixa.json');
  const base = adaptCaixaLotomania(
    f2997.raw,
    caixaSource(f2997.meta.url, f2997.meta.fetchedAt, f2997.meta.sha256),
  );

  it('2997.caixa: 20 dezenas, data, 7 faixas em centavos e next concurso', () => {
    expect(base.lottery).toBe('lotomania');
    expect(base.contest).toBe(2997);
    expect(base.drawDate).toBe('2026-11-09');
    expect(base.numbers).toEqual([
      3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 76, 78, 79, 81, 82, 98,
    ]);
    expect(base.drawOrder).toEqual([
      30, 82, 17, 73, 70, 98, 76, 45, 3, 13, 11, 21, 79, 34, 39, 78, 10, 35, 9, 81,
    ]);
    expect(base.special).toBe(false);
    expect(base.accumulated).toBe(true);
    expect(base.status).toBe('completo');
    expect(base.nextContest).toBe(2998);
    expect(base.nextDrawDate).toBe('2026-11-11');
    expect(base.nextEstimateCents).toBe(480_000_000);
    expect(base.prizes).toEqual([
      { tier: 1, description: '20 acertos', winners: 0, prizeCents: 0 },
      { tier: 2, description: '19 acertos', winners: 2, prizeCents: 12_789_547 },
      { tier: 3, description: '18 acertos', winners: 58, prizeCents: 275_637 },
      { tier: 4, description: '17 acertos', winners: 595, prizeCents: 26_868 },
      { tier: 5, description: '16 acertos', winners: 3533, prizeCents: 4_525 },
      { tier: 6, description: '15 acertos', winners: 14866, prizeCents: 1_075 },
      { tier: 7, description: '0 acertos', winners: 0, prizeCents: 0 },
    ]);
  });

  it('2997.guidi (F2) produz o mesmo DrawResult (sem source)', () => {
    const fGuidi = loadFixture('2997.guidi.json');
    const draw = adaptCaixaLotomania(fGuidi.raw, {
      kind: 'fallback-comunitario',
      url: fGuidi.meta.url,
      fetchedAt: fGuidi.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('2997.loteriascaixa (F3) produz o mesmo DrawResult nos campos de sorteio/rateio', () => {
    const fComm = loadFixture('2997.loteriascaixa.json');
    const draw = adaptCommunityLotomania(fComm.raw, {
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

describe('concurso 1 (F6, 02/10/1999): "00", piso 1999 e 6 faixas sem 15 acertos', () => {
  it('aceita o piso 1999 (P23), mapeia "00" → 0 e o zerado da faixa 6 → tier 7', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaLotomania(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(draw.contest).toBe(1);
    expect(draw.drawDate).toBe('1999-10-02');
    expect(draw.numbers).toEqual([
      0, 6, 11, 14, 16, 21, 22, 25, 32, 33, 34, 46, 61, 70, 73, 78, 88, 89, 90, 95,
    ]);
    expect(draw.numbers[0]).toBe(0); // "00" → 0 (D13)
    expect(draw.drawOrder?.includes(0)).toBe(true);
    // 6 faixas: 20–16 acertos + zerado (faixa 6 CRUA no payload de 1999,
    // mapeada por ACERTOS para o tier 7 — P14/P16).
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 7]);
    expect(draw.prizes[5]).toEqual({
      tier: 7,
      description: '0 acertos',
      winners: 0,
      prizeCents: 0,
    });
    expect(draw.accumulated).toBe(true);
  });
});

describe('tier pelo número de ACERTOS de descricaoFaixa (nunca pelo faixa cru)', () => {
  const f2997 = loadFixture('2997.caixa.json');
  const src = () => caixaSource(f2997.meta.url, f2997.meta.fetchedAt);

  it('faixas embaralhadas no payload ainda mapeiam 20 → tier 1 … 0 acertos → tier 7', () => {
    const raw = structuredClone(f2997.raw) as Record<string, unknown>;
    const faixas = raw.listaRateioPremio as Record<string, unknown>[];
    raw.listaRateioPremio = faixas.map((r, i) => ({ ...r, faixa: 10 - i }));
    const draw = adaptCaixaLotomania(raw, src());
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('zerado com faixa 6 crua (época antiga) e 15 acertos ausente: mapeia por acertos', () => {
    const raw = structuredClone(f2997.raw) as Record<string, unknown>;
    // Renumerar as faixas cruas 1..6 na ordem "antiga" (15 acertos sai e o
    // zerado cai na faixa 6): a saída NORMALIZADA continua tiers 1–5 + 7.
    const faixas = raw.listaRateioPremio as Record<string, unknown>[];
    const semQuinze = faixas.filter((r) => r.descricaoFaixa !== '15 acertos');
    raw.listaRateioPremio = semQuinze.map((r, i) => ({ ...r, faixa: i + 1 }));
    const draw = adaptCaixaLotomania(raw, src());
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 7]);
  });

  it('rótulo desconhecido rejeita (falha fechada)', () => {
    const raw = structuredClone(f2997.raw) as Record<string, unknown>;
    raw.listaRateioPremio = [
      { faixa: 1, descricaoFaixa: '21 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
    ];
    expect(() => adaptCaixaLotomania(raw, src())).toThrow(ConsistencyError);

    raw.listaRateioPremio = [
      { faixa: 7, descricaoFaixa: 'zerado', numeroDeGanhadores: 0, valorPremio: 0 },
    ];
    expect(() => adaptCaixaLotomania(raw, src())).toThrow(ConsistencyError);
  });
});

describe('rejeições (falha fechada)', () => {
  const f2997 = loadFixture('2997.caixa.json');
  const src = () => caixaSource(f2997.meta.url, f2997.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f2997.raw) as Record<string, unknown>);
  }

  it('data anterior a 1999 rejeita (P23)', () => {
    expect(() => brDateToIso('01/10/1998', 1999)).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaLotomania(
        mutate((p) => ({ ...p, dataApuracao: '01/10/1998' })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('dezena fora de 0–99, não-2-dígitos, repetida ou quantidade != 20 rejeita', () => {
    // "100" não é dezena de 2 dígitos (fora do formato e do universo).
    expect(() =>
      adaptCaixaLotomania(
        mutate((p) => {
          const dezenas = [...(p.listaDezenas as string[])];
          dezenas[0] = '100';
          return { ...p, listaDezenas: dezenas };
        }),
        src(),
      ),
    ).toThrow(ConsistencyError);
    // "1" também não (formato de 2 dígitos, P8).
    expect(() =>
      adaptCaixaLotomania(
        mutate((p) => {
          const dezenas = [...(p.listaDezenas as string[])];
          dezenas[0] = '1';
          return { ...p, listaDezenas: dezenas };
        }),
        src(),
      ),
    ).toThrow(ConsistencyError);
    // Repetida.
    expect(() =>
      adaptCaixaLotomania(
        mutate((p) => {
          const dezenas = [...(p.listaDezenas as string[])];
          dezenas[1] = dezenas[0] ?? '03';
          return { ...p, listaDezenas: dezenas };
        }),
        src(),
      ),
    ).toThrow(ConsistencyError);
    // Quantidade != 20.
    expect(() =>
      adaptCaixaLotomania(
        mutate((p) => ({ ...p, listaDezenas: (p.listaDezenas as string[]).slice(0, 19) })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('rateio parcial desconhecido e rateio completo incompleto rejeitam em assertLotomaniaConsistency', () => {
    const draw = adaptCaixaLotomania(f2997.raw, src());

    expect(() =>
      assertLotomaniaConsistency({ ...draw, status: 'parcial' }, f2997.meta.fetchedAt),
    ).toThrow(ConsistencyError);

    expect(() =>
      assertLotomaniaConsistency(
        { ...draw, prizes: draw.prizes.filter((p) => p.tier !== 3) },
        f2997.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // Concurso 1 (antigo) SEM tier 6 (15 acertos) é válido — tier 6 é opcional.
    const semQuinze = {
      ...draw,
      prizes: draw.prizes.filter((p) => p.tier !== 6),
    };
    expect(() => assertLotomaniaConsistency(semQuinze, f2997.meta.fetchedAt)).not.toThrow();
    // EVIDÊNCIA 2990 (payload oficial, 21/10/2026): PREFIXO CONTÍGUO de faixas
    // zeradas a partir do topo é legítimo — 2997 tem a faixa 1 zerada
    // (acumulada), então zerar a faixa 2 também é coerente (o falso positivo
    // que rejeitou o backfill da Lotomania em 2990):
    expect(() =>
      assertLotomaniaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 2 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f2997.meta.fetchedAt,
      ),
    ).not.toThrow();
    // Incoerência REAL: faixa zerada ABAIXO de faixa com ganhadores (o valor
    // deveria ter descido) — 2997 tem as faixas 3–6 pagando, então zerar a
    // faixa 3 continua rejeitado:
    expect(() =>
      assertLotomaniaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 3 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f2997.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // Incoerência REAL: ganhadores > 0 com prêmio zerado:
    expect(() =>
      assertLotomaniaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 3 ? { ...p, prizeCents: 0 } : p)),
        },
        f2997.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertLotomaniaConsistency(
        {
          ...draw,
          accumulated: false,
          special: false,
          prizes: draw.prizes.map((p) => (p.tier === 1 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f2997.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // O tier 7 ("0 acertos") com 0 ganhadores/prêmio 0 em completo é aceito (2997).
    const zeradoZerado = {
      ...draw,
      prizes: draw.prizes.map((p) => (p.tier === 7 ? { ...p, winners: 0, prizeCents: 0 } : p)),
    };
    expect(() => assertLotomaniaConsistency(zeradoZerado, f2997.meta.fetchedAt)).not.toThrow();
  });

  it('payload CAIXA com acumulado=false quando faixa 1 tem 0 ganhadores rejeita', () => {
    // 2997: faixa 1 (20 acertos) zerada + acumulado=true — coerente (P22).
    const f = f2997;
    const raw = structuredClone(f.raw) as Record<string, unknown>;
    expect(() =>
      adaptCaixaLotomania({ ...raw, acumulado: false }, caixaSource(f.meta.url, f.meta.fetchedAt)),
    ).toThrow(ConsistencyError);
  });
});

/**
 * EVIDÊNCIA 2990 (F9 — fixture oficial capturada da CAIXA em 2026-11-18,
 * concurso de 21/10/2026): rateio com PREFIXO CONTÍGUO de faixas zeradas
 * (faixa 1 acumulada 0/0 + faixa 2 com 0 ganhadores/0 prêmio) e faixas 3–6
 * pagando — o payload oficial que o backfill rejeitava é COERENTE.
 */
describe('concurso 2990 (F9): faixa 2 zerada abaixo da faixa 1 acumulada é legítimo', () => {
  const f2990 = loadFixture('2990.caixa.json');
  const draw = adaptCaixaLotomania(
    f2990.raw,
    caixaSource(f2990.meta.url, f2990.meta.fetchedAt, f2990.meta.sha256),
  );

  it('2990 adapta: completo, 20 dezenas, acumulado=true, 7 faixas do payload', () => {
    expect(draw.contest).toBe(2990);
    expect(draw.status).toBe('completo');
    expect(draw.numbers).toHaveLength(20);
    expect(draw.accumulated).toBe(true);
    expect(draw.prizes).toHaveLength(7);
  });

  it('2990: faixa 2 (19 acertos) com 0 ganhadores/0 prêmio; faixa 3 paga R$ 33,2285', () => {
    const faixa2 = draw.prizes.find((p) => p.tier === 2);
    const faixa3 = draw.prizes.find((p) => p.tier === 3);
    expect(faixa2?.winners).toBe(0);
    expect(faixa2?.prizeCents).toBe(0);
    expect(faixa2?.description).toContain('19');
    expect(faixa3?.winners).toBe(29);
    expect(faixa3?.prizeCents).toBe(33_2285); // 3322.85 × 100
  });

  it('2990 passa na assertConsistency (o falso positivo do backfill não volta)', () => {
    expect(() => assertLotomaniaConsistency(draw, f2990.meta.fetchedAt)).not.toThrow();
  });

  it('incoerências reais seguem rejeitadas (com a base do 2990)', () => {
    // faixa 4 zerada com a faixa 3 PAGANDO acima — não-descida de valor:
    const midZerado = {
      ...draw,
      prizes: draw.prizes.map((p) => (p.tier === 4 ? { ...p, winners: 0, prizeCents: 0 } : p)),
    };
    expect(() => assertLotomaniaConsistency(midZerado, f2990.meta.fetchedAt)).toThrow(
      ConsistencyError,
    );
    // ganhadores com prêmio zerado:
    const ganhadoresSemPremio = {
      ...draw,
      prizes: draw.prizes.map((p) => (p.tier === 4 ? { ...p, prizeCents: 0 } : p)),
    };
    expect(() => assertLotomaniaConsistency(ganhadoresSemPremio, f2990.meta.fetchedAt)).toThrow(
      ConsistencyError,
    );
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais)', () => {
  const f2997 = loadFixture('2997.caixa.json');
  const src = () => caixaSource(f2997.meta.url, f2997.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f2997.raw) as Record<string, unknown>);
  }

  it('dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaLotomania(f2997.raw, src()).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCaixaLotomania(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaLotomania(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaLotomania(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const nulos = adaptCaixaLotomania(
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
    const semOpcionais = adaptCaixaLotomania(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('concurso 1 (1999): dataProximoConcurso vazia e nomeTimeCoracaoMesSorte vazio', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaLotomania(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(draw.nextDrawDate).toBeUndefined();
    expect(draw.nextContest).toBe(2);
    // Sem extra na Lotomania: o "\u0000×16"/vazio é descartado e extra fica null.
    expect(draw.extra).toBeNull();
    expect(draw.location?.place).toBeUndefined();
  });

  it('espelho malformado e concursoEspecial com faixa 1 zerada', () => {
    const fCom = loadFixture('2997.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    expect(() => adaptCommunityLotomania({ concurso: 'x' }, comSource)).toThrow(ConsistencyError);

    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    // 2997 tem faixa 1 zerada: acumulou divergente de true rejeita...
    expect(() => adaptCommunityLotomania({ ...raw, acumulou: false }, comSource)).toThrow(
      ConsistencyError,
    );
    // ...mas em concurso especial a CAIXA pode publicar true ou false.
    const premiacoes = raw.premiacoes as Record<string, unknown>[];
    for (const acumulou of [true, false]) {
      expect(() =>
        adaptCommunityLotomania(
          { ...raw, concursoEspecial: true, acumulou, premiacoes },
          comSource,
        ),
      ).not.toThrow();
    }
  });
});

describe('espelho: opcionais do próximo concurso e rateio parcial (ramos reais)', () => {
  const fCom = loadFixture('2997.loteriascaixa.json');
  const comSource: DrawSource = {
    kind: 'fallback-comunitario',
    verifiedOfficial: false,
    url: fCom.meta.url,
    fetchedAt: fCom.meta.fetchedAt,
  };

  it('dataProximoConcurso vazia/nula, proximoConcurso e estimativa nulos → undefined', () => {
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    const vazia = adaptCommunityLotomania(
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

    const nula = adaptCommunityLotomania({ ...raw, dataProximoConcurso: null }, comSource);
    expect(nula.nextDrawDate).toBeUndefined();

    const ausente = structuredClone(raw) as Record<string, unknown>;
    delete ausente.dataProximoConcurso;
    delete ausente.proximoConcurso;
    delete ausente.valorEstimadoProximoConcurso;
    const sem = adaptCommunityLotomania(ausente, comSource);
    expect(sem.nextDrawDate).toBeUndefined();
    expect(sem.nextContest).toBeUndefined();
    expect(sem.nextEstimateCents).toBeUndefined();
  });

  it('rateio totalmente zerado → status parcial e prizes vazios (formato conhecido)', () => {
    const f = loadFixture('2997.caixa.json');
    const raw = structuredClone(f.raw) as Record<string, unknown>;
    const faixas = (raw.listaRateioPremio as Record<string, unknown>[]).map((r) => ({
      ...r,
      numeroDeGanhadores: 0,
      valorPremio: 0,
    }));
    const draw = adaptCaixaLotomania(
      { ...raw, listaRateioPremio: faixas },
      caixaSource(f.meta.url, f.meta.fetchedAt),
    );
    expect(draw.status).toBe('parcial');
    expect(draw.prizes).toEqual([]);
  });
});

describe('snapshot (D23)', () => {
  it('DrawSchema e LotomaniaSnapshotSchema validam o 2997; lottery divergente rejeita', () => {
    const f = loadFixture('2997.caixa.json');
    const draw = adaptCaixaLotomania(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(LotomaniaDrawSchema.safeParse(draw).success).toBe(true);
    const snapshot = { schemaVersion: 1, lottery: 'lotomania', draws: [draw] };
    expect(LotomaniaSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(LotomaniaSnapshotSchema.safeParse({ ...snapshot, lottery: 'quina' }).success).toBe(
      false,
    );
  });

  it('DrawSchema rejeita dezena fora do universo 0–99 (ex.: 100) e quantidade != 20', () => {
    const f = loadFixture('2997.caixa.json');
    const draw = adaptCaixaLotomania(f.raw, caixaSource(f.meta.url, f.meta.fetchedAt));
    expect(
      LotomaniaDrawSchema.safeParse({ ...draw, numbers: [...draw.numbers.slice(1), 100] }).success,
    ).toBe(false);
    expect(
      LotomaniaDrawSchema.safeParse({ ...draw, numbers: draw.numbers.slice(0, 19) }).success,
    ).toBe(false);
  });
});
