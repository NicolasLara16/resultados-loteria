/**
 * Testes do schema, adapter e consistência da Dia de Sorte contra FIXTURES
 * REAIS (`tests/fixtures/diadesorte/`).
 *
 * Fixtures (capturadas na 3.2-2, URLs do docs/01):
 * - 1344.caixa.json         (F1, 10/11/2026, mês sorteado "Março" → id 3)
 * - 1344.guidi.json         (F2, espelho bruto idêntico)
 * - 1344.loteriascaixa.json (F3, espelho comunitário, mesSorte "Março")
 * - 1343.caixa.json         (F4, 09/11/2026, ACUMULADO: 0 ganhadores na faixa 1)
 * - 1.caixa.json            (F6, 19/05/2018, 5 faixas e mês pelo NÚMERO "2")
 * (F5 não se aplica: a Dia de Sorte não tem concurso especial conhecido.)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import { ConsistencyError, brDateToIso } from '../../core/adapt-common';
import { monthIdFromLabel, monthLabel } from '../months';
import {
  adaptCaixaDiaDeSorte,
  adaptCommunityDiaDeSorte,
  assertDiaDeSorteConsistency,
  monthExtraFromLabel,
  resolveDiaDeSorteTier,
} from '../adapter';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'diadesorte');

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

describe('fixtures reais da Dia de Sorte: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '1344.caixa.json',
      '1344.guidi.json',
      '1344.loteriascaixa.json',
      '1343.caixa.json',
      '1.caixa.json',
    ]) {
      const fixture = loadFixture(name);
      expect(sha256(fixture.body)).toBe(fixture.meta.sha256);
      expect(fixture.meta.httpStatus).toBe(200);
      expect(fixture.meta.url).toMatch(/^https:\/\//);
    }
  });
});

describe('adapter CAIXA — concurso 1344 (F1) e espelhos (F2/F3)', () => {
  const f1344 = loadFixture('1344.caixa.json');
  const base = adaptCaixaDiaDeSorte(
    f1344.raw,
    caixaSource(f1344.meta.url, f1344.meta.fetchedAt, f1344.meta.sha256),
  );

  it('1344.caixa: dezenas, mês "Março" → id 3 (D15), acumulado=false e 5 faixas em centavos', () => {
    expect(base.lottery).toBe('diadesorte');
    expect(base.contest).toBe(1344);
    expect(base.drawDate).toBe('2026-11-10');
    expect(base.numbers).toEqual([1, 4, 8, 12, 23, 25, 26]);
    expect(base.drawOrder).toEqual([23, 4, 8, 26, 1, 12, 25]); // ordem do sorteio
    expect(base.special).toBe(false);
    expect(base.accumulated).toBe(false);
    expect(base.status).toBe('completo');
    expect(base.extra).toEqual({ kind: 'month', id: 3, label: 'Março' });
    expect(base.prizes).toEqual([
      { tier: 1, description: '7 acertos', winners: 3, prizeCents: 147426191 },
      { tier: 2, description: '6 acertos', winners: 91, prizeCents: 299586 },
      { tier: 3, description: '5 acertos', winners: 4049, prizeCents: 2500 },
      { tier: 4, description: '4 acertos', winners: 49897, prizeCents: 500 },
      { tier: 5, description: 'Mês da Sorte', winners: 161917, prizeCents: 250 },
    ]);
    expect(base.nextContest).toBe(1345);
    expect(base.nextDrawDate).toBe('2026-11-11');
    expect(base.nextEstimateCents).toBe(10_000_000);
    expect(base.winnerLocations).toEqual([{ city: 'CANAL ELETRONICO', uf: '--', winners: 3 }]);
  });

  it('1344.guidi (F2) produz o mesmo DrawResult (sem source)', () => {
    const fGuidi = loadFixture('1344.guidi.json');
    const draw = adaptCaixaDiaDeSorte(fGuidi.raw, {
      kind: 'fallback-comunitario',
      url: fGuidi.meta.url,
      fetchedAt: fGuidi.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('1344.loteriascaixa (F3) produz o mesmo DrawResult nos campos de sorteio/rateio', () => {
    const fComm = loadFixture('1344.loteriascaixa.json');
    const draw = adaptCommunityDiaDeSorte(fComm.raw, {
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
    expect(draw.extra).toEqual(base.extra); // mesSorte "Março" → id 3 (D15)
    expect(draw.prizes).toEqual(base.prizes);
    expect(draw.accumulated).toBe(base.accumulated);
    expect(draw.special).toBe(base.special);
    expect(draw.status).toBe(base.status);
    expect(draw.nextContest).toBe(base.nextContest);
    expect(draw.nextDrawDate).toBe(base.nextDrawDate);
    expect(draw.nextEstimateCents).toBe(base.nextEstimateCents);
  });
});

describe('fixtures 1343 (F4, acumulado) e 1 (F6, 2018)', () => {
  it('1343 (F4): acumulado com 0 ganhadores na faixa 1; mês "Outubro" → id 10', () => {
    const f = loadFixture('1343.caixa.json');
    const draw = adaptCaixaDiaDeSorte(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(1343);
    expect(draw.accumulated).toBe(true);
    expect(draw.prizes[0]).toEqual({
      tier: 1,
      description: '7 acertos',
      winners: 0,
      prizeCents: 0,
    });
    expect(draw.extra).toEqual({ kind: 'month', id: 10, label: 'Outubro' });
  });

  it('1 (F6, 19/05/2018): piso 2018, mês pelo NÚMERO "2" → id 2/"Fevereiro" (formato antigo)', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaDiaDeSorte(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(1);
    expect(draw.drawDate).toBe('2018-05-19');
    expect(draw.numbers).toHaveLength(7);
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5]); // P16 fechado por fixture
    expect(draw.extra).toEqual({ kind: 'month', id: 2, label: 'Fevereiro' });
    expect(draw.accumulated).toBe(false);
  });
});

describe('rejeições (falha fechada)', () => {
  const f1344 = loadFixture('1344.caixa.json');

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f1344.raw) as Record<string, unknown>);
  }

  function src(): DrawSource {
    return caixaSource(f1344.meta.url, f1344.meta.fetchedAt);
  }

  it('data anterior a 2018 rejeita (piso do concurso 1, P23)', () => {
    expect(() => brDateToIso('31/12/2017', 2018)).toThrow(ConsistencyError);
    // Mesmo ano, mas ANTES do concurso 1 (19/05/2018) rejeita pela minDate:
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, dataApuracao: '18/05/2018' })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('faixa desconhecida rejeita (mapeamento pelos ACERTOS de descricaoFaixa, nunca pelo faixa cru)', () => {
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({
          ...p,
          listaRateioPremio: [
            { faixa: 1, descricaoFaixa: '3 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
          ],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() => resolveDiaDeSorteTier('Faixa misteriosa')).toThrow(ConsistencyError);
    // Trocando o número cru da faixa NÃO muda o tier (6 acertos continua tier 2):
    const trocado = adaptCaixaDiaDeSorte(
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
    expect(trocado.prizes.find((p) => p.tier === 2)?.winners).toBe(91);
  });

  it('dezena fora de 1–31, repetida ou quantidade ≠ 7 rejeita', () => {
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, listaDezenas: ['00', '04', '08', '12', '23', '25', '26'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, listaDezenas: ['32', '04', '08', '12', '23', '25', '26'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, listaDezenas: ['01', '01', '08', '12', '23', '25', '26'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, listaDezenas: ['01', '04', '08', '12', '23', '25'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, listaDezenas: ['02', '01', '04', '08', '12', '23', '25', '26'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('mês da sorte ausente ou desconhecido rejeita (ConsistencyError, D15)', () => {
    const nulo = mutate((p) => ({ ...p, nomeTimeCoracaoMesSorte: '\u0000\u0000\u0000\u0000' }));
    expect(() => adaptCaixaDiaDeSorte(nulo, src())).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, nomeTimeCoracaoMesSorte: 'Messona' })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() => monthExtraFromLabel('')).toThrow(ConsistencyError);
    expect(() => monthExtraFromLabel('13')).toThrow(ConsistencyError);
    expect(monthExtraFromLabel('2')).toEqual({ id: 2, label: 'Fevereiro' }); // formato antigo (concurso 1)
    const nfd = 'mArÇo'.normalize('NFD');
    const saida = monthExtraFromLabel(nfd); // acento decomposto também casa (D15)
    expect(saida.id).toBe(3);
    expect(saida.label.normalize('NFC')).toBe('mArÇo');
  });

  it('rateio completo sem faixa, faixa >=2 zerada e faixa 1 zerada sem acumulado rejeitam', () => {
    const draw = adaptCaixaDiaDeSorte(f1344.raw, src());
    // Sem a faixa 5 (Mês da Sorte)
    expect(() =>
      assertDiaDeSorteConsistency(
        { ...draw, prizes: draw.prizes.filter((p) => p.tier !== 5) },
        f1344.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // Faixa 2 com winners=0
    expect(() =>
      assertDiaDeSorteConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 2 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f1344.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // Sem extra (mês)
    expect(() =>
      assertDiaDeSorteConsistency({ ...draw, extra: null }, f1344.meta.fetchedAt),
    ).toThrow(ConsistencyError);
    // Faixa 1 zerada com accumulated=false e special=false (concurso 1343):
    const f1343 = loadFixture('1343.caixa.json');
    const draw1343 = adaptCaixaDiaDeSorte(
      f1343.raw,
      caixaSource(f1343.meta.url, f1343.meta.fetchedAt, f1343.meta.sha256),
    );
    expect(() =>
      assertDiaDeSorteConsistency(
        { ...draw1343, accumulated: false, special: false },
        f1343.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });

  it('acumulado divergente (1343) e espelho comunitário inválido rejeitam', () => {
    const f1343 = loadFixture('1343.caixa.json');
    const raw1343 = structuredClone(f1343.raw) as Record<string, unknown>;
    expect(() =>
      adaptCaixaDiaDeSorte(
        { ...raw1343, acumulado: false },
        caixaSource(f1343.meta.url, f1343.meta.fetchedAt),
      ),
    ).toThrow(ConsistencyError);

    const fCom = loadFixture('1344.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    expect(() => adaptCommunityDiaDeSorte({ concurso: 'x' }, comSource)).toThrow(ConsistencyError);
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(() => adaptCommunityDiaDeSorte({ ...rawCom, mesSorte: null }, comSource)).toThrow(
      ConsistencyError,
    );
  });

  it('rateio parcial desconhecido rejeita em assertDiaDeSorteConsistency', () => {
    const draw = adaptCaixaDiaDeSorte(f1344.raw, src());
    expect(() =>
      assertDiaDeSorteConsistency({ ...draw, status: 'parcial' }, f1344.meta.fetchedAt),
    ).toThrow(ConsistencyError);
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais) — diadesorte', () => {
  const f1344 = loadFixture('1344.caixa.json');
  const src = () => caixaSource(f1344.meta.url, f1344.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f1344.raw) as Record<string, unknown>);
  }

  it('caixa: dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaDiaDeSorte(f1344.raw, src()).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaDiaDeSorte(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaDiaDeSorte(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('caixa: numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const base = adaptCaixaDiaDeSorte(f1344.raw, src());
    expect(base.nextContest).toBe(1345);
    expect(base.nextEstimateCents).toBe(10_000_000);
    const nulos = adaptCaixaDiaDeSorte(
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
    const semOpcionais = adaptCaixaDiaDeSorte(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('community: mesmos ramos de opcionais do próximo concurso', () => {
    const fCom = loadFixture('1344.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(adaptCommunityDiaDeSorte(raw, comSource).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCommunityDiaDeSorte({ ...raw, dataProximoConcurso: '' }, comSource).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCommunityDiaDeSorte({ ...raw, dataProximoConcurso: null }, comSource).nextDrawDate,
    ).toBeUndefined();
    const nulos = adaptCommunityDiaDeSorte(
      { ...raw, proximoConcurso: null, valorEstimadoProximoConcurso: null },
      comSource,
    );
    expect(nulos.nextContest).toBeUndefined();
    expect(nulos.nextEstimateCents).toBeUndefined();
    const semOpcionais = { ...raw };
    delete semOpcionais.proximoConcurso;
    delete semOpcionais.valorEstimadoProximoConcurso;
    const out = adaptCommunityDiaDeSorte(semOpcionais, comSource);
    expect(out.nextContest).toBeUndefined();
    expect(out.nextEstimateCents).toBeUndefined();
  });

  it('faixa 1 zerada (não-especial) exige acumulado=true; especial aceita o payload', () => {
    // Não-especial: ganhadores 0 + acumulado=false → rejeita; true → aceita.
    const zerada = mutate((p) => ({
      ...p,
      listaRateioPremio: (p.listaRateioPremio as Array<Record<string, unknown>>).map(
        (r: Record<string, unknown>, i: number) =>
          i === 0 ? { ...r, numeroDeGanhadores: 0, valorPremio: 0 } : r,
      ),
    }));
    const zeradaObj = zerada as Record<string, unknown>;
    expect(() => adaptCaixaDiaDeSorte({ ...zeradaObj, acumulado: false }, src())).toThrow(
      ConsistencyError,
    );
    expect(() => adaptCaixaDiaDeSorte({ ...zeradaObj, acumulado: true }, src())).not.toThrow();
    // Especial: aceita os dois sentidos do próprio payload (P18).
    expect(() =>
      adaptCaixaDiaDeSorte({ ...zeradaObj, indicadorConcursoEspecial: 2, acumulado: false }, src()),
    ).not.toThrow();
    expect(() =>
      adaptCaixaDiaDeSorte({ ...zeradaObj, indicadorConcursoEspecial: 2, acumulado: true }, src()),
    ).not.toThrow();

    // Community: mesmos ramos.
    const fCom = loadFixture('1344.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    const comZerada = {
      ...rawCom,
      premiacoes: (rawCom.premiacoes as Array<Record<string, unknown>>).map((r, i) =>
        i === 0 ? { ...r, ganhadores: 0, valorPremio: 0 } : r,
      ),
    };
    expect(() => adaptCommunityDiaDeSorte({ ...comZerada, acumulou: false }, comSource)).toThrow(
      ConsistencyError,
    );
    expect(() =>
      adaptCommunityDiaDeSorte({ ...comZerada, acumulou: true }, comSource),
    ).not.toThrow();
    expect(() =>
      adaptCommunityDiaDeSorte(
        { ...comZerada, concursoEspecial: true, acumulou: false },
        comSource,
      ),
    ).not.toThrow();
  });
});

describe('months (D15) — contrato com o adapter', () => {
  it('monthIdFromLabel fecha o ciclo com monthLabel para os 12 meses', () => {
    for (let id = 1; id <= 12; id++) {
      expect(monthIdFromLabel(monthLabel(id))).toBe(id);
    }
  });
});
