/**
 * Testes de contrato das URLs por fonte e do catch-up da CLI
 * (docs/01 §1/§3.1; regra 7 da equipe; D30; docs/17 §2.2 — A2):
 *
 * 1. `buildSourceUrl`: para TODAS as modalidades com bloco de dados
 *    (`listWithData()`), por concurso (`/<id>/<n>`) e por "último"
 *    (CAIXA `/api/<id>`, guidi `/loteria/<id>/ultimo`, loteriascaixa
 *    `/api/<id>/latest`). O sufixo de "último" foi corrigido em 17/11/2026
 *    após sonda real: sem ele a guidi devolve corpo vazio e a
 *    loteriascaixa devolve o histórico completo (> 1 MB).
 * 2. `runLatest` ESPAÇA os GETs do catch-up (1 req/5 s): o espaçamento vive
 *    no guardFetch (net.ts, achado MEDIO do auditor-seg) e o relógio/espera
 *    são INJETÁVEIS — os testes medem os instantes no relógio falso.
 * 3. A2 (docs/17 §2.2): catch-up CONTÍGUO a partir de `lastSaved + 1`
 *    (corrige C5 — nunca pula para `newest − 19`), limite de 20 por
 *    execução, `gap-too-large` acima do limite (padrão 50) e BOOTSTRAP de
 *    1 concurso com snapshot vazio (não é backfill, D36 suspenso).
 * 4. `runAuto` sem travamento (C4): janela perdida ou `nextDrawDate`
 *    ausente → catch-up; snapshot vazio → bootstrap.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Draw } from '../../lotteries/core/types';
import type { FetchResult } from '../sources/http';
import { getById, listWithData } from '../../lotteries/core/registry';
import { readExisting, writeSnapshot } from '../repository/store';
import {
  CATCH_UP_GAP_LIMIT,
  CATCH_UP_SPACING_MS,
  buildSourceUrl,
  runAuto,
  runLatest,
  type CliOptions,
} from '../ingest/run';

/** Fonte fake que serve a fixture da Mega com o `numero` pedido. */
function fakeMegaSource(latest: number): {
  fetch: (url: string) => Promise<FetchResult>;
  urls: string[];
} {
  const fixtures = join(process.cwd(), 'tests', 'fixtures', 'megasena');
  const raw = readFileSync(join(fixtures, '3084.caixa.json'), 'utf8');
  const urls: string[] = [];
  return {
    urls,
    fetch: async (url: string): Promise<FetchResult> => {
      urls.push(url);
      const match = /\/(\d+)$/.exec(url);
      if (match) {
        const contest = Number(match[1]);
        if (contest > latest) {
          return { status: 500, body: 'Ocorreu um erro inesperado.', sha256: 'a'.repeat(64) };
        }
        const cloned = { ...(JSON.parse(raw) as Record<string, unknown>), numero: contest };
        return { status: 200, body: JSON.stringify(cloned), sha256: 'b'.repeat(64) };
      }
      const cloned = { ...(JSON.parse(raw) as Record<string, unknown>), numero: latest };
      return { status: 200, body: JSON.stringify(cloned), sha256: 'b'.repeat(64) };
    },
  };
}

/**
 * Relógio/espera falsos PADRÃO dos testes da CLI (o guarda de rede, net.ts,
 * espaça no relógio falso: sem atraso real e com espaçamento mensurável).
 */
const fakeClock = { current: Date.parse('2026-11-17T20:00:00Z') };
const fakeNow = (): Date => new Date(fakeClock.current);
const fakeSleep = async (ms: number): Promise<void> => {
  fakeClock.current += ms;
};

function baseOptions(dir: string, overrides: Partial<CliOptions> = {}): CliOptions {
  return {
    dataDir: dir,
    lottery: 'megasena',
    dryRun: false,
    clock: { now: fakeNow, sleep: fakeSleep, spacingMs: CATCH_UP_SPACING_MS },
    ...overrides,
  };
}

describe('buildSourceUrl — contrato por fonte e modalidade (listWithData)', () => {
  it('por CONCURSO: base/<id>/<n> em todas as fontes e modalidades', () => {
    for (const mod of listWithData()) {
      for (const source of [
        'caixaPrimary',
        'caixaSecondary',
        'communityGuidi',
        'communityLoteriasApi',
      ]) {
        expect(buildSourceUrl(source as never, mod.id, 1234), `${source}/${mod.id}`).toContain(
          `/${mod.id}/1234`,
        );
      }
    }
  });

  it('por ÚLTIMO: sufixo por fonte (docs/01 §1/§3.1), para as 7 modalidades', () => {
    const expected: Record<string, (lottery: string) => string> = {
      caixaPrimary: (id) => `https://servicebus2.caixa.gov.br/portaldeloterias/api/${id}`,
      caixaSecondary: (id) => `https://servicebus3.caixa.gov.br/portaldeloterias/api/${id}`,
      communityGuidi: (id) => `https://api.guidi.dev.br/loteria/${id}/ultimo`,
      communityLoteriasApi: (id) => `https://loteriascaixa-api.herokuapp.com/api/${id}/latest`,
    };
    for (const mod of listWithData()) {
      for (const source of Object.keys(expected)) {
        const url = buildSourceUrl(source as never, mod.id, null);
        expect(url, `${source}/${mod.id}`).toBe(expected[source]!(mod.id));
      }
    }
    expect(listWithData()).toHaveLength(7); // 4 do 3.1 + 3 do 3.2 (com bloco de dados)
  });
});

describe('runLatest — espaçamento do catch-up (1 req/5 s, injetável)', () => {
  let dir = '';
  let clock: { current: number };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'catch-up-spacing-'));
    clock = { current: Date.parse('2026-11-17T20:00:00Z') };
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Relógio falso: a espera AVANÇA o relógio (espaçamento sem custo real). */
  const fakeNow = (): Date => new Date(clock.current);
  const fakeSleep = async (ms: number): Promise<void> => {
    clock.current += ms;
  };

  /** Snapshot com último = 3084 (fixture real), como nos testes da CLI. */
  function seedSnapshot(contest: number): void {
    const fixtures = join(process.cwd(), 'tests', 'fixtures', 'megasena');
    const raw = JSON.parse(readFileSync(join(fixtures, '3084.caixa.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    const meta = JSON.parse(readFileSync(join(fixtures, '3084.caixa.meta.json'), 'utf8')) as {
      url: string;
      fetchedAt: string;
    };
    const draw = getById('megasena')!.adapt!(raw, {
      kind: 'caixa-oficial',
      url: meta.url,
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    const ajustado = { ...(draw as unknown as Record<string, unknown>), contest };
    writeSnapshot(dir, 'megasena', [ajustado as unknown as Draw], {
      lastFetchedAt: meta.fetchedAt,
      checkedAt: meta.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
    });
  }

  /** Fonte fake TIMED: serve a fixture com o numero pedido e registra o
   * instante (relógio falso) de cada GET. */
  function fakeTimedFetch(latest: number): {
    fetch: (url: string) => Promise<FetchResult>;
    calls: () => number;
    instants: number[];
  } {
    const fixtures = join(process.cwd(), 'tests', 'fixtures', 'megasena');
    const body = readFileSync(join(fixtures, '3084.caixa.json'), 'utf8');
    let calls = 0;
    const instants: number[] = [];
    return {
      fetch: async (url: string): Promise<FetchResult> => {
        calls += 1;
        instants.push(clock.current);
        const match = /\/(\d+)$/.exec(url);
        const contest = match ? Number(match[1]) : latest;
        const cloned = { ...(JSON.parse(body) as Record<string, unknown>), numero: contest };
        return { status: 200, body: JSON.stringify(cloned), sha256: 'a'.repeat(64) };
      },
      calls: () => calls,
      instants,
    };
  }

  it('espaça CADA GET pendente em 5 s (guarda de rede, relógio falso)', async () => {
    seedSnapshot(3084);
    const { fetch, calls, instants } = fakeTimedFetch(3086); // gap 2: 3085 + 3086
    const code = await runLatest(
      {
        dataDir: dir,
        lottery: 'megasena',
        dryRun: true, // nada é gravado; o foco é o espaçamento
        clock: { now: fakeNow, sleep: fakeSleep, spacingMs: CATCH_UP_SPACING_MS },
      },
      fetch,
    );
    expect(code).toBe(0);
    expect(calls()).toBe(3); // latest + 3085 + 3086
    // ≥ 5 s entre QUAISQUER GETs (o guardFetch espaça a cadeia inteira):
    for (let i = 1; i < instants.length; i++) {
      expect(instants[i]! - instants[i - 1]!, `GET ${i}`).toBeGreaterThanOrEqual(
        CATCH_UP_SPACING_MS,
      );
    }
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('sem pendências (nada novo), nenhum atraso é acionado', async () => {
    seedSnapshot(3084);
    const { fetch, calls, instants } = fakeTimedFetch(3084);
    const code = await runLatest(
      {
        dataDir: dir,
        lottery: 'megasena',
        dryRun: true,
        clock: { now: fakeNow, sleep: fakeSleep, spacingMs: CATCH_UP_SPACING_MS },
      },
      fetch,
    );
    expect(code).toBe(0);
    expect(calls()).toBe(1); // só o "latest"
    expect(instants.length).toBe(1); // nenhuma espera
  });
});

describe('A2 (docs/17 §2.2) — catch-up contíguo, gap-too-large e bootstrap', () => {
  let dir = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'catch-up-a2-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function seedLast(contest: number): void {
    const fixtures = join(process.cwd(), 'tests', 'fixtures', 'megasena');
    const raw = JSON.parse(readFileSync(join(fixtures, '3084.caixa.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    const meta = JSON.parse(readFileSync(join(fixtures, '3084.caixa.meta.json'), 'utf8')) as {
      url: string;
      fetchedAt: string;
    };
    const draw = getById('megasena')!.adapt!(raw, {
      kind: 'caixa-oficial',
      url: meta.url,
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    writeSnapshot(
      dir,
      'megasena',
      [{ ...(draw as unknown as Record<string, unknown>), contest } as unknown as Draw],
      {
        lastFetchedAt: meta.fetchedAt,
        checkedAt: meta.fetchedAt,
        partialContests: [],
        unverifiedContests: [],
        command: 'ingest',
      },
    );
  }

  it('C5: catch-up CONTÍGUO a partir de lastSaved+1 (não pula para newest−19)', async () => {
    seedLast(3084);
    const source = fakeMegaSource(3090); // atraso de 6 concursos
    const code = await runLatest(baseOptions(dir), source.fetch);
    expect(code).toBe(0);
    // Contíguo: 3084 + 3085..3090, SEM lacuna:
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([
      3084, 3085, 3086, 3087, 3088, 3089, 3090,
    ]);
    // URLs em ordem: 1º o latest, depois 3085..3090:
    expect(source.urls[0]).toContain('/megasena');
    expect(
      source.urls.filter((u) => /\/\d+$/.test(u)).map((u) => Number(/\/(\d+)$/.exec(u)?.[1])),
    ).toEqual([3085, 3086, 3087, 3088, 3089, 3090]);
  });

  it('C5: atraso de 25 → 20 por execução, sem lacuna; o resto fica para o próximo tick', async () => {
    seedLast(3084);
    const source = fakeMegaSource(3109); // gap 25 (≤ limite 50)
    const code = await runLatest(baseOptions(dir), source.fetch);
    expect(code).toBe(0);
    const stored = readExisting(dir, 'megasena').draws.map((d) => d.contest);
    expect(stored).toHaveLength(21); // 3084 + 20 do catch-up
    expect(stored[0]).toBe(3084);
    expect(stored[stored.length - 1]).toBe(3104); // lastSaved + 20, contíguo
  });

  it('atraso > limite (padrão 50) → gap_too_large, nada é buscado, snapshot intacto', async () => {
    seedLast(3084);
    const source = fakeMegaSource(3180); // gap 96 > 50
    const code = await runLatest(baseOptions(dir), source.fetch);
    expect(code).toBe(4); // EXIT_SNAPSHOT_CORRUPT: exige intervenção (backfill D36)
    const stored = readExisting(dir, 'megasena').draws.map((d) => d.contest);
    expect(stored).toEqual([3084]); // intacto
    expect(source.urls).toHaveLength(1); // só o "latest"; nenhum GET pendente
  });

  it('limite de gap é configurável (CliOptions.catchUpGapLimit)', async () => {
    seedLast(3084);
    const source = fakeMegaSource(3120); // gap 36: > 10 (limite injetado), ≤ 50
    const code = await runLatest(baseOptions(dir, { catchUpGapLimit: 10 }), source.fetch);
    expect(code).toBe(4);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
    expect(CATCH_UP_GAP_LIMIT).toBe(50); // padrão do docs/17 §2.2
  });

  it('BOOTSTRAP: snapshot vazio → grava SÓ o concurso mais novo (1 GET)', async () => {
    const source = fakeMegaSource(3086); // sem backfill (D36 suspenso)
    const code = await runLatest(baseOptions(dir), source.fetch);
    expect(code).toBe(0);
    const stored = readExisting(dir, 'megasena');
    expect(stored.draws.map((d) => d.contest)).toEqual([3086]); // só o mais novo
    expect(stored.draws[0]?.status).toBe('completo');
    expect(source.urls).toHaveLength(1); // nenhum catch-up no bootstrap
    expect(source.urls[0]).toContain('/megasena'); // URL de "último" (buildSourceUrl)
  });

  it('BOOTSTRAP com fonte fora do ar → exit 2 e snapshot vazio intacto', async () => {
    const source = fakeMegaSource(3086);
    const failing = async (): Promise<FetchResult> => {
      return { status: 500, body: '', sha256: 'a'.repeat(64) };
    };
    const code = await runLatest({ ...baseOptions(dir), sources: ['caixaPrimary'] }, failing);
    expect(code).toBe(2);
    expect(readExisting(dir, 'megasena').draws).toEqual([]);
    void source;
  });
});

describe('A2/C4 (docs/17 §2.2) — runAuto sem travamento', () => {
  let dir = '';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'catch-up-auto-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function seedLast(contest: number, nextDrawDate: string | undefined): void {
    const fixtures = join(process.cwd(), 'tests', 'fixtures', 'megasena');
    const raw = JSON.parse(readFileSync(join(fixtures, '3084.caixa.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    const meta = JSON.parse(readFileSync(join(fixtures, '3084.caixa.meta.json'), 'utf8')) as {
      url: string;
      fetchedAt: string;
    };
    const draw = getById('megasena')!.adapt!(raw, {
      kind: 'caixa-oficial',
      url: meta.url,
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    const ajustado = {
      ...(draw as unknown as Record<string, unknown>),
      contest,
      nextDrawDate,
    };
    writeSnapshot(dir, 'megasena', [ajustado as unknown as Draw], {
      lastFetchedAt: meta.fetchedAt,
      checkedAt: meta.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
    });
  }

  it('janela PERDIDA (now > nextDrawDate) → catch-up encontra o concurso (regressão C4)', async () => {
    seedLast(3084, '2026-11-12');
    // now = 14/11 10h (dia seguinte à janela perdida de 12/11): antes travava.
    const source = fakeMegaSource(3085);
    const code = await runAuto(
      { ...baseOptions(dir), nowIso: '2026-11-14T10:00:00-03:00' },
      source.fetch,
    );
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084, 3085]);
  });

  it('sem nextDrawDate no payload → catch-up (não sai sem fazer nada, C4)', async () => {
    seedLast(3084, undefined);
    const source = fakeMegaSource(3086);
    const code = await runAuto(
      { ...baseOptions(dir), nowIso: '2026-11-14T10:00:00-03:00' },
      source.fetch,
    );
    expect(code).toBe(0);
    // Catch-up contíguo: 3084 + 3085 + 3086 (a fonte fake serve por número).
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084, 3085, 3086]);
  });

  it('snapshot vazio → bootstrap de 1 concurso (auto)', async () => {
    const source = fakeMegaSource(3086);
    const code = await runAuto(baseOptions(dir), source.fetch);
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3086]);
  });

  it('antes da janela: idle (nada, exit 0) — D17 preservado', async () => {
    seedLast(3084, '2026-11-12');
    const source = fakeMegaSource(3099);
    const code = await runAuto(
      { ...baseOptions(dir), nowIso: '2026-11-10T22:00:00-03:00' },
      source.fetch,
    );
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
    expect(source.urls).toHaveLength(0); // nenhum GET fora da janela
  });

  it('dia da janela antes das 20h: idle (nada, exit 0)', async () => {
    seedLast(3084, '2026-11-12');
    const source = fakeMegaSource(3099);
    const code = await runAuto(
      { ...baseOptions(dir), nowIso: '2026-11-12T15:00:00-03:00' },
      source.fetch,
    );
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
    expect(source.urls).toHaveLength(0);
  });
});
