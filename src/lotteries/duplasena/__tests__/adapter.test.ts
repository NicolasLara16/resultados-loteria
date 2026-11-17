/**
 * Testes do schema, adapter e consistência da Dupla Sena contra FIXTURES
 * REAIS (`tests/fixtures/duplasena/`).
 *
 * Fixtures (capturadas na 3.2-2, URLs do docs/01):
 * - 3030.caixa.json         (F1, 09/11/2026, ACUMULADO: senas dos dois
 *                            sorteios sem ganhadores)
 * - 3030.guidi.json         (F2, espelho bruto idêntico)
 * - 3030.loteriascaixa.json (F3, espelho comunitário: 12 dezenas = os 2
 *                            sorteios concatenados)
 * - 2940.caixa.json         (F5, 04/04/2026, Dupla de Páscoa 2026, especial=2,
 *                            8 faixas SEM faixa extra — bônus fora do rateio
 *                            segue P17 pendente)
 * - 1.caixa.json            (F6, 06/11/2001, formato antigo: 4 faixas,
 *                            sem terno)
 * - ultimo.caixa.json       (3033, 16/11/2026, acumulado)
 * (F4 não se aplica: 3030 já é acumulado.)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DrawResult, DrawSource } from '../../core/types';
import { ConsistencyError, brDateToIso } from '../../core/adapt-common';
import {
  adaptCaixaDuplaSena,
  adaptCommunityDuplaSena,
  assertDuplaSenaConsistency,
  resolveDuplaSenaTier,
} from '../adapter';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'duplasena');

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

describe('fixtures reais da Dupla Sena: integridade auditável', () => {
  it('sha256 de cada fixture bate com o meta.json registrado', () => {
    for (const name of [
      '3030.caixa.json',
      '3030.guidi.json',
      '3030.loteriascaixa.json',
      '2940.caixa.json',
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

describe('adapter CAIXA — concurso 3030 (F1) e espelhos (F2/F3)', () => {
  const f3030 = loadFixture('3030.caixa.json');
  const base = adaptCaixaDuplaSena(
    f3030.raw,
    caixaSource(f3030.meta.url, f3030.meta.fetchedAt, f3030.meta.sha256),
  );

  it('3030.caixa: DOIS sorteios, 8 faixas (P16: 1–4 = 1º, 5–8 = 2º) e acumulado', () => {
    expect(base.lottery).toBe('duplasena');
    expect(base.contest).toBe(3030);
    expect(base.drawDate).toBe('2026-11-09');
    expect(base.numbers).toEqual([7, 8, 18, 24, 31, 37]);
    expect(base.secondNumbers).toEqual([15, 16, 17, 21, 29, 30]);
    expect(base.drawOrder).toEqual([18, 24, 7, 31, 8, 37]); // 6 primeiras da ordem física
    expect(base.special).toBe(false);
    expect(base.accumulated).toBe(true);
    expect(base.status).toBe('completo');
    expect(base.extra).toBeNull(); // a Dupla não tem extra
    expect(base.prizes).toEqual([
      { tier: 1, description: '6 acertos', winners: 0, prizeCents: 0 }, // sena 1º
      { tier: 2, description: '5 acertos', winners: 21, prizeCents: 649162 },
      { tier: 3, description: '4 acertos', winners: 1168, prizeCents: 13338 },
      { tier: 4, description: '3 acertos', winners: 23782, prizeCents: 327 },
      { tier: 5, description: '6 acertos', winners: 0, prizeCents: 0 }, // sena 2º
      { tier: 6, description: '5 acertos', winners: 28, prizeCents: 438184 },
      { tier: 7, description: '4 acertos', winners: 1149, prizeCents: 13559 },
      { tier: 8, description: '3 acertos', winners: 22271, prizeCents: 349 },
    ]);
    expect(base.nextContest).toBe(3031);
    expect(base.nextDrawDate).toBe('2026-11-11');
    expect(base.nextEstimateCents).toBe(1_220_000_000);
  });

  it('3030.guidi (F2) produz o mesmo DrawResult (sem source)', () => {
    const fGuidi = loadFixture('3030.guidi.json');
    const draw = adaptCaixaDuplaSena(fGuidi.raw, {
      kind: 'fallback-comunitario',
      url: fGuidi.meta.url,
      fetchedAt: fGuidi.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(withoutSource(draw)).toEqual(withoutSource(base));
  });

  it('3030.loteriascaixa (F3) produz o mesmo DrawResult nos campos de sorteio/rateio', () => {
    const fComm = loadFixture('3030.loteriascaixa.json');
    const draw = adaptCommunityDuplaSena(fComm.raw, {
      kind: 'fallback-comunitario',
      url: fComm.meta.url,
      fetchedAt: fComm.meta.fetchedAt,
      verifiedOfficial: false,
    });
    expect(draw.lottery).toBe(base.lottery);
    expect(draw.contest).toBe(base.contest);
    expect(draw.drawDate).toBe(base.drawDate);
    expect(draw.numbers).toEqual(base.numbers);
    expect(draw.secondNumbers).toEqual(base.secondNumbers);
    expect(draw.drawOrder).toEqual(base.drawOrder); // 6 primeiras das 12 do espelho
    expect(draw.prizes).toEqual(base.prizes);
    expect(draw.accumulated).toBe(base.accumulated);
    expect(draw.special).toBe(base.special);
    expect(draw.status).toBe(base.status);
    expect(draw.nextContest).toBe(base.nextContest);
    expect(draw.nextDrawDate).toBe(base.nextDrawDate);
    expect(draw.nextEstimateCents).toBe(base.nextEstimateCents);
  });
});

describe('fixtures 2940 (F5 Dupla de Páscoa), 1 (F6, 2001) e 3033 (acumulado)', () => {
  it('2940 (F5): especial=true (indicador=2), rateio com as MESMAS 8 faixas (sem extra; P17 pendente)', () => {
    const f = loadFixture('2940.caixa.json');
    const draw = adaptCaixaDuplaSena(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(2940);
    expect(draw.drawDate).toBe('2026-04-04');
    expect(draw.special).toBe(true);
    expect(draw.accumulated).toBe(false);
    expect(draw.numbers).toEqual([5, 13, 18, 29, 31, 33]);
    expect(draw.secondNumbers).toEqual([1, 8, 15, 19, 21, 22]);
    expect(draw.prizes).toHaveLength(8); // sem faixa extra no payload (P17)
    expect(draw.prizes[0]).toEqual({
      tier: 1,
      description: '6 acertos',
      winners: 4,
      prizeCents: 1004945988,
    });
    expect(draw.prizes[4]).toEqual({
      tier: 5,
      description: '6 acertos',
      winners: 1,
      prizeCents: 409785551,
    });
  });

  it('1 (F6, 06/11/2001): piso 2001 e formato ANTIGO com 4 faixas (1, 5, 6, 7 — sem terno)', () => {
    const f = loadFixture('1.caixa.json');
    const draw = adaptCaixaDuplaSena(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(1);
    expect(draw.drawDate).toBe('2001-11-06');
    expect(draw.numbers).toHaveLength(6);
    expect(draw.secondNumbers).toHaveLength(6);
    expect(draw.prizes.map((p) => p.tier)).toEqual([1, 5, 6, 7]);
    expect(draw.prizes.map((p) => p.description)).toEqual([
      '6 acertos',
      '6 acertos',
      '5 acertos',
      '4 acertos',
    ]);
    expect(draw.accumulated).toBe(true); // senas dos dois sorteios sem ganhadores
  });

  it('3033 (ultimo, 16/11/2026): acumulado com as duas senas zeradas', () => {
    const f = loadFixture('ultimo.caixa.json');
    const draw = adaptCaixaDuplaSena(
      f.raw,
      caixaSource(f.meta.url, f.meta.fetchedAt, f.meta.sha256),
    );
    expect(draw.contest).toBe(3033);
    expect(draw.accumulated).toBe(true);
    expect(draw.prizes.find((p) => p.tier === 1)?.winners).toBe(0);
    expect(draw.prizes.find((p) => p.tier === 5)?.winners).toBe(0);
  });
});

describe('rejeições (falha fechada)', () => {
  const f3030 = loadFixture('3030.caixa.json');

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f3030.raw) as Record<string, unknown>);
  }

  function src(): DrawSource {
    return caixaSource(f3030.meta.url, f3030.meta.fetchedAt);
  }

  it('data anterior a 2001 rejeita (piso do concurso 1, P23)', () => {
    expect(() => brDateToIso('31/10/2000', 2001)).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, dataApuracao: '05/11/2001' })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('2º sorteio ausente, incompleto ou com dezena repetida rejeita', () => {
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, listaDezenasSegundoSorteio: null })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, listaDezenasSegundoSorteio: ['15', '16', '17', '21', '29'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    const draw = adaptCaixaDuplaSena(f3030.raw, src());
    expect(() =>
      assertDuplaSenaConsistency(
        { ...draw, secondNumbers: [15, 15, 17, 21, 29, 30] },
        f3030.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertDuplaSenaConsistency(
        { ...draw, secondNumbers: [16, 15, 17, 21, 29, 30] },
        f3030.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertDuplaSenaConsistency({ ...draw, secondNumbers: undefined }, f3030.meta.fetchedAt),
    ).toThrow(ConsistencyError);
  });

  it('faixa desconhecida rejeita (acertos de descricaoFaixa, sorteio pelo intervalo do faixa cru)', () => {
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({
          ...p,
          listaRateioPremio: [
            { faixa: 1, descricaoFaixa: '2 acertos', numeroDeGanhadores: 0, valorPremio: 0 },
          ],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() => resolveDuplaSenaTier(9, '6 acertos')).toThrow(ConsistencyError);
    expect(() => resolveDuplaSenaTier(3, 'Faixa misteriosa')).toThrow(ConsistencyError);
    // Trocando o número cru DENTRO do mesmo intervalo não muda o tier:
    const trocado = adaptCaixaDuplaSena(
      mutate((p) => ({
        ...p,
        listaRateioPremio: (p.listaRateioPremio as Array<Record<string, unknown>>).map((r) =>
          (r as { faixa: number }).faixa === 2 ? { ...(r as object), faixa: 3 } : r,
        ),
      })),
      src(),
    );
    expect(trocado.prizes.find((p) => p.tier === 2)?.winners).toBe(21);
  });

  it('dezena fora de 1–50, repetida ou quantidade ≠ 6 rejeita (nos dois sorteios)', () => {
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, listaDezenas: ['00', '08', '18', '24', '31', '37'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, listaDezenasSegundoSorteio: ['51', '16', '17', '21', '29', '30'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, listaDezenas: ['07', '07', '18', '24', '31', '37'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, listaDezenas: ['07', '08', '18', '24', '31'] })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({
          ...p,
          listaDezenasSegundoSorteio: ['15', '16', '17', '21', '29', '30', '31'],
        })),
        src(),
      ),
    ).toThrow(ConsistencyError);
  });

  it('rateio completo sem sena, faixa não-sena zerada e sena zerada sem acumulado rejeitam', () => {
    const draw = adaptCaixaDuplaSena(f3030.raw, src());
    expect(() =>
      assertDuplaSenaConsistency(
        { ...draw, prizes: draw.prizes.filter((p) => p.tier !== 5) },
        f3030.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    expect(() =>
      assertDuplaSenaConsistency(
        {
          ...draw,
          prizes: draw.prizes.map((p) => (p.tier === 2 ? { ...p, winners: 0, prizeCents: 0 } : p)),
        },
        f3030.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
    // 2940 (especial) tem ganhadores nas senas; zerando-as com acumulado=false rejeita:
    const f2940 = loadFixture('2940.caixa.json');
    const draw2940 = adaptCaixaDuplaSena(
      f2940.raw,
      caixaSource(f2940.meta.url, f2940.meta.fetchedAt, f2940.meta.sha256),
    );
    expect(() =>
      assertDuplaSenaConsistency(
        {
          ...draw2940,
          special: false,
          prizes: draw2940.prizes.map((p) =>
            p.tier === 1 ? { ...p, winners: 0, prizeCents: 0 } : p,
          ),
        },
        f2940.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });

  it('acumulado divergente (3030) e espelho comunitário inválido rejeitam', () => {
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, acumulado: false })),
        src(),
      ),
    ).toThrow(ConsistencyError);

    const fCom = loadFixture('3030.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    expect(() => adaptCommunityDuplaSena({ concurso: 'x' }, comSource)).toThrow(ConsistencyError);
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(() => adaptCommunityDuplaSena({ ...rawCom, acumulou: false }, comSource)).toThrow(
      ConsistencyError,
    );
    // Espelho com faixa fora de 1–8 rejeita:
    const comFaixa9 = {
      ...rawCom,
      premiacoes: [{ descricao: '6 acertos', faixa: 9, ganhadores: 0, valorPremio: 0 }],
    };
    expect(() => adaptCommunityDuplaSena(comFaixa9, comSource)).toThrow(ConsistencyError);
  });

  it('rateio parcial desconhecido rejeita em assertDuplaSenaConsistency', () => {
    const draw = adaptCaixaDuplaSena(f3030.raw, src());
    expect(() =>
      assertDuplaSenaConsistency({ ...draw, status: 'parcial' }, f3030.meta.fetchedAt),
    ).toThrow(ConsistencyError);
  });

  it('rateio VAZIO (parcial P2) e 2º sorteio com tamanho errado rejeitam no assert', () => {
    // Rateio vazio → parcial (assertSenasEAacumulado retorna cedo; P22 não se aplica):
    const semRateio = adaptCaixaDuplaSena(
      mutate((p) => ({ ...p, listaRateioPremio: [] })),
      src(),
    );
    expect(semRateio.status).toBe('parcial');
    expect(semRateio.prizes).toEqual([]);
    // Rateio TODO ZERADO (parcial P2) com acumulado=false: vira parcial, não
    // rejeita pela heurística P22 (revisão adm-eng, igual às demais modalidades).
    const zerado = adaptCaixaDuplaSena(
      mutate((p) => ({
        ...p,
        acumulado: false,
        listaRateioPremio: (p.listaRateioPremio as Record<string, unknown>[]).map((r) => ({
          ...r,
          numeroDeGanhadores: 0,
          valorPremio: 0,
        })),
      })),
      src(),
    );
    expect(zerado.status).toBe('parcial');
    expect(zerado.prizes).toEqual([]);
    // 2º sorteio com tamanho errado (chamada direta ao assert com Draw manipulado):
    const draw = adaptCaixaDuplaSena(f3030.raw, src());
    expect(() =>
      assertDuplaSenaConsistency(
        { ...draw, secondNumbers: draw.secondNumbers!.slice(0, 5) },
        f3030.meta.fetchedAt,
      ),
    ).toThrow(ConsistencyError);
  });
});

describe('normalização dos opcionais do próximo concurso (ramos reais) — duplasena', () => {
  const f3030 = loadFixture('3030.caixa.json');
  const src = () => caixaSource(f3030.meta.url, f3030.meta.fetchedAt);

  function mutate(
    transform: (payload: Record<string, unknown>) => Record<string, unknown>,
  ): unknown {
    return transform(structuredClone(f3030.raw) as Record<string, unknown>);
  }

  it('caixa: dataProximoConcurso presente/vazia/nula/ausente → nextDrawDate ISO ou undefined', () => {
    expect(adaptCaixaDuplaSena(f3030.raw, src()).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, dataProximoConcurso: '' })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, dataProximoConcurso: null })),
        src(),
      ).nextDrawDate,
    ).toBeUndefined();
    const semData = mutate((p) => {
      delete p.dataProximoConcurso;
      return p;
    });
    expect(adaptCaixaDuplaSena(semData, src()).nextDrawDate).toBeUndefined();
  });

  it('caixa: numeroConcursoProximo e valorEstimadoProximoConcurso nulos/ausentes', () => {
    const base = adaptCaixaDuplaSena(f3030.raw, src());
    expect(base.nextContest).toBe(3031);
    expect(base.nextEstimateCents).toBe(1_220_000_000);
    const nulos = adaptCaixaDuplaSena(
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
    const semOpcionais = adaptCaixaDuplaSena(ausentes, src());
    expect(semOpcionais.nextContest).toBeUndefined();
    expect(semOpcionais.nextEstimateCents).toBeUndefined();
  });

  it('community: mesmos ramos de opcionais do próximo concurso', () => {
    const fCom = loadFixture('3030.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const raw = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(adaptCommunityDuplaSena(raw, comSource).nextDrawDate).toBe('2026-11-11');
    expect(
      adaptCommunityDuplaSena({ ...raw, dataProximoConcurso: '' }, comSource).nextDrawDate,
    ).toBeUndefined();
    expect(
      adaptCommunityDuplaSena({ ...raw, dataProximoConcurso: null }, comSource).nextDrawDate,
    ).toBeUndefined();
    const nulos = adaptCommunityDuplaSena(
      { ...raw, proximoConcurso: null, valorEstimadoProximoConcurso: null },
      comSource,
    );
    expect(nulos.nextContest).toBeUndefined();
    expect(nulos.nextEstimateCents).toBeUndefined();
    const semOpcionais = { ...raw };
    delete semOpcionais.proximoConcurso;
    delete semOpcionais.valorEstimadoProximoConcurso;
    const out = adaptCommunityDuplaSena(semOpcionais, comSource);
    expect(out.nextContest).toBeUndefined();
    expect(out.nextEstimateCents).toBeUndefined();
  });

  it('senas zeradas exigem acumulado=true; especial aceita o payload (P18, caixa e espelho)', () => {
    // Não-especial: 3030 tem as duas senas zeradas; acumulado=false → rejeita.
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, acumulado: false })),
        src(),
      ),
    ).toThrow(ConsistencyError);
    // Especial: aceita os dois sentidos do próprio payload.
    expect(() =>
      adaptCaixaDuplaSena(
        { ...(mutate((p) => p) as Record<string, unknown>), indicadorConcursoEspecial: 2 },
        src(),
      ),
    ).not.toThrow();
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2, acumulado: false })),
        src(),
      ),
    ).not.toThrow();
    expect(() =>
      adaptCaixaDuplaSena(
        mutate((p) => ({ ...p, indicadorConcursoEspecial: 2, acumulado: true })),
        src(),
      ),
    ).not.toThrow();

    // Community: mesmos ramos.
    const fCom = loadFixture('3030.loteriascaixa.json');
    const comSource: DrawSource = {
      kind: 'fallback-comunitario',
      verifiedOfficial: false,
      url: fCom.meta.url,
      fetchedAt: fCom.meta.fetchedAt,
    };
    const rawCom = structuredClone(fCom.raw) as Record<string, unknown>;
    expect(() =>
      adaptCommunityDuplaSena({ ...rawCom, concursoEspecial: true }, comSource),
    ).not.toThrow();
    expect(() =>
      adaptCommunityDuplaSena({ ...rawCom, concursoEspecial: true, acumulou: false }, comSource),
    ).not.toThrow();
    expect(() =>
      adaptCommunityDuplaSena({ ...rawCom, concursoEspecial: true, acumulou: true }, comSource),
    ).not.toThrow();
  });
});
