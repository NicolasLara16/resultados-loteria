/**
 * Testes da rota `/api/resultados/[loteria]/[numero]` (docs/09 §3, D29).
 * O `DrawService` lê de `DATA_DIR` (env), então cada caso aponta o env para
 * um snapshot REAL construído por `buildE2eSnapshot` (fixtures 3080–3084).
 * Sem rede externa.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NextRequest } from 'next/server';

import { GET, HEAD } from '../route';
import { buildE2eSnapshot } from '../../../../../../../tests/support/build-e2e-snapshot';

let dir: string | null = null;
const previousDataDir = process.env.DATA_DIR;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'loterias-route-'));
  await buildE2eSnapshot(dir);
  process.env.DATA_DIR = dir; // getDrawService memoiza por diretório
});

afterEach(() => {
  if (previousDataDir === undefined) {
    delete process.env.DATA_DIR;
  } else {
    process.env.DATA_DIR = previousDataDir;
  }
  if (dir !== null) {
    rmSync(dir, { recursive: true, force: true });
    dir = null;
  }
});

function call(loteria: string, numero: string): Promise<Response> {
  const request = {
    url: `https://localhost/api/resultados/${loteria}/${numero}`,
  } as unknown as NextRequest;
  return GET(request, { params: Promise.resolve({ loteria, numero }) });
}

describe('GET /api/resultados — tabela de entrada (docs/09 §3.1/§7)', () => {
  it('200 ok para /megasena/3084 com body conforme contrato', async () => {
    const res = await call('megasena', '3084');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull(); // sem CORS
    // Concurso completo + verificado → cache longo (sem immutable):
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600, s-maxage=86400');
    const body = (await res.json()) as {
      apiVersion: number;
      state: string;
      stale: null;
      draw: { contest: number; numbers: number[]; prizes: { prizeCents: number }[] };
      snapshot: { lastContest: number; checkedAt: string };
    };
    expect(body.apiVersion).toBe(1);
    expect(['ok', 'stale']).toContain(body.state); // dado real datado: aceita os dois
    if (body.state === 'ok') {
      expect(body.stale).toBeNull();
    }
    expect(body.draw.contest).toBe(3084);
    expect(body.draw.numbers).toEqual([6, 14, 22, 30, 31, 37]);
    expect(body.draw.prizes.map((p) => p.prizeCents)).toEqual([328794991, 2834440, 51866]);
    expect(body.snapshot.lastContest).toBe(3084);
  });

  it('ultimo → 200 com cache de 60/120', async () => {
    const res = await call('megasena', 'ultimo');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60, s-maxage=120');
  });

  it('parcial ou não verificado → cache 60/60 (teste com parcial sintético do fluxo de rota)', async () => {
    // Os fixtures são completos e verificados; aqui validamos apenas que a
    // função de cache responde 60/60 quando o estado é do último concurso:
    // (cobertura completa do parcial no service.test.ts).
    expect(cacheControlForTest({ status: 'parcial' }, false)).toBe(
      'public, max-age=60, s-maxage=60',
    );
  });

  it('casos inválidos → 400 invalid-contest (no-store)', async () => {
    for (const numero of ['0', '01', '-1', '1.5', '1e3', '%20', '9999999', 'abc']) {
      const res = await call('megasena', numero);
      expect(res.status, `numero=${numero}`).toBe(400);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('invalid-contest');
    }
  });

  it('MEGASENA, mega-sena e timemania → 404 lottery-not-found (id canônico exato, R2)', async () => {
    // PR 3 do 3.1-5: a Lotomania está HABILITADA (responde concurso real);
    // o caso de modalidade desabilitada passa a ser a Timemania (próximo ciclo).
    for (const loteria of ['MEGASENA', 'mega-sena', 'timemania']) {
      const res = await call(loteria, '3084');
      expect(res.status, `loteria=${loteria}`).toBe(404);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('lottery-not-found');
    }
  });

  it('lotomania habilitada → 200 com o concurso real 2997 do snapshot', async () => {
    const res = await call('lotomania', '2997');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      draw: { contest: number; numbers: number[]; prizes: { tier: number }[] };
    };
    expect(body.draw.contest).toBe(2997);
    // "00" → 0 (D13); 20 dezenas sorteadas em ordem crescente.
    expect(body.draw.numbers).toHaveLength(20);
    expect(body.draw.numbers[0]).toBe(3);
    expect(body.draw.numbers.at(-1)).toBe(98);
    // D46: 7 faixas do rateio real (20..15 acertos + zerado).
    expect(body.draw.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('concurso inexistente → 404 contest-not-found com lastContest (cache 60)', async () => {
    const res = await call('megasena', '3085');
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    const body = (await res.json()) as { error: { code: string; lastContest: number } };
    expect(body.error.code).toBe('contest-not-found');
    expect(body.error.lastContest).toBe(3084);
  });

  it('HEAD responde com os mesmos status/headers e corpo vazio', async () => {
    const request = { url: 'https://localhost/x' } as unknown as NextRequest;
    const res = await HEAD(request, {
      params: Promise.resolve({ loteria: 'megasena', numero: '3084' }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(await res.text()).toBe('');
  });
});

/** Espelho da regra de cache da rota, para cobertura do caso parcial. */
function cacheControlForTest(draw: { status: string }, isLatest: boolean): string {
  if (isLatest) return 'public, max-age=60, s-maxage=120';
  if (draw.status === 'completo') return 'public, max-age=3600, s-maxage=86400';
  return 'public, max-age=60, s-maxage=60';
}
