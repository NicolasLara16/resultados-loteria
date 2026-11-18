/**
 * Testes do tick do worker (docs/17 §2.1–§2.3, D52–D54; A5) — SEM rede:
 * relógio, RNG, espera (sleep) e fonte de rede INJETADOS; a espera falsa
 * AVANÇA o relógio, então o espaçamento global de 1 req/5 s é medido em
 * tempo falso. Fixtures REAIS por modalidade (megasena 3084, quina 7164,
 * lotofacil 3826, lotomania 2997) alimentam a fonte falsa.
 *
 * Cobertura obrigatória da revisão da A3:
 * - fila GLOBAL de 1 req/5 s entre modalidades (não por modalidade);
 * - isolamento: erro em uma modalidade não impede as outras;
 * - lock ocupado → pula com errorClass 'lock', status não regravado;
 * - windowAttempts: sucesso SEM novidade ZERA (falhas consecutivas na
 *   janela); falha na janela incrementa;
 * - fase `partial` com janela aberta → ação `latest` + `refresh-partial`;
 * - 403 → errorClass 'blocked' (regra 7);
 * - SIGTERM limpo: a tentativa em curso TERMINA, lock liberado, saída 0.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Draw, LotteryId } from '../../src/lotteries/core/types';
import { getById } from '../../src/lotteries/core/registry';
import { writeSnapshot } from '../../src/data/repository/store';
import { defaultStatus, readStatus, writeStatus } from '../../src/data/ingest/status';
import { brtInstant } from '../../src/data/ingest/schedule';
import {
  RETRY_AFTER_FALLBACK_MS,
  runDaemon,
  runTick,
  tickOnce,
  type TickOptions,
} from '../../src/data/ingest/tick';
import { GlobalRateLimiter } from '../../src/data/ingest/net';
import type { FetchResult } from '../../src/data/sources/http';
import type { IngestLog } from '../../src/data/ingest/run';

const REPO = process.cwd();

/** Corpo bruto REAL por modalidade (fixtures da fase 02/03). */
const FIXTURES: Record<string, { contest: number; file: string }> = {
  megasena: { contest: 3084, file: 'tests/fixtures/megasena/3084.caixa.json' },
  quina: { contest: 7164, file: 'tests/fixtures/quina/7164.caixa.json' },
  lotofacil: { contest: 3826, file: 'tests/fixtures/lotofacil/3826.caixa.json' },
  lotomania: { contest: 2997, file: 'tests/fixtures/lotomania/2997.caixa.json' },
};

function fixtureBody(id: string): string {
  return readFileSync(join(REPO, FIXTURES[id]!.file), 'utf8');
}

/**
 * Fonte falsa: serve a fixture de CADA modalidade com o `numero` pedido;
 * `failIds` falha (HTTP 500) sempre; `status403` responde 403 (anti-bot).
 */
function fakeSources(
  opts: {
    latest?: Partial<Record<string, number>>;
    failIds?: string[];
    status403?: boolean;
  } = {},
): {
  fetch: (url: string) => Promise<FetchResult>;
  instants: number[];
  urls: string[];
} {
  const instants: number[] = [];
  const urls: string[] = [];
  const fetch = async (url: string): Promise<FetchResult> => {
    instants.push(currentClock);
    urls.push(url);
    const id = (/(?:^|\/)(megasena|quina|lotofacil|lotomania)(?:\/|$)/.exec(url)?.[1] ??
      'megasena') as string;
    if (opts.failIds?.includes(id)) {
      return { status: 500, body: '', sha256: 'a'.repeat(64) };
    }
    if (opts.status403) {
      return { status: 403, body: 'Forbidden', sha256: 'a'.repeat(64) };
    }
    const match = /\/(\d+)$/.exec(url);
    const latest = opts.latest?.[id] ?? FIXTURES[id]!.contest;
    let contest: number;
    if (match) {
      contest = Number(match[1]);
      if (contest > latest) {
        return { status: 500, body: 'Ocorreu um erro inesperado.', sha256: 'a'.repeat(64) };
      }
    } else {
      contest = latest;
    }
    const cloned = {
      ...(JSON.parse(fixtureBody(id)) as Record<string, unknown>),
      numero: contest,
    };
    return { status: 200, body: JSON.stringify(cloned), sha256: 'b'.repeat(64) };
  };
  return { fetch, instants, urls };
}

// --- relógio/RNG/espera falsos (a espera avança o relógio) ------------------
let currentClock = 0;
const fakeNow = (): Date => new Date(currentClock);
const fakeSleep = async (ms: number): Promise<void> => {
  currentClock += ms;
  // cede o event loop (macrotask): sem isto, o laço do daemon cascata em
  // microtasks e MORRE DE FOME os timers (poll do teste e o testTimeout).
  await new Promise((resolve) => setTimeout(resolve, 0));
};
const fakeRng = (): number => 0.5;

interface Ctx {
  dir: string;
  log: IngestLog;
  events: { event: string; fields: Record<string, unknown> }[];
}

let ctx: Ctx;

beforeEach(() => {
  currentClock = brtInstant('2026-11-17', 20, 0).getTime(); // terça 20:00 BRT
  ctx = {
    dir: mkdtempSync(join(tmpdir(), 'ingest-tick-')),
    log: () => {},
    events: [],
  };
  ctx.log = (event, fields = {}) => {
    ctx.events.push({ event, fields });
  };
});

afterEach(() => {
  rmSync(ctx.dir, { recursive: true, force: true });
});

/** Draw REAL (fixture) com overrides, pronto para writeSnapshot. */
function realDraw(id: LotteryId, overrides: Partial<Draw> = {}): Draw {
  const meta = JSON.parse(
    readFileSync(join(REPO, FIXTURES[id]!.file.replace('.caixa.json', '.caixa.meta.json')), 'utf8'),
  ) as { url: string; fetchedAt: string };
  const raw = JSON.parse(fixtureBody(id)) as Record<string, unknown>;
  const draw = getById(id)!.adapt!(raw, {
    kind: 'caixa-oficial',
    url: meta.url,
    fetchedAt: meta.fetchedAt,
    verifiedOfficial: true,
  });
  return { ...(draw as unknown as Draw), ...overrides };
}

function seedSnapshot(id: LotteryId, overrides: Partial<Draw> = {}): void {
  const draw = realDraw(id, overrides);
  writeSnapshot(ctx.dir, id, [draw], {
    lastFetchedAt: draw.source.fetchedAt,
    checkedAt: draw.source.fetchedAt,
    partialContests: [],
    unverifiedContests: [],
    command: 'ingest',
  });
}

function baseOptions(overrides: Partial<TickOptions> = {}): TickOptions {
  return {
    dataDir: ctx.dir,
    lotteries: ['megasena', 'quina'],
    now: fakeNow,
    rng: fakeRng,
    sleep: fakeSleep,
    log: ctx.log,
    ...overrides,
  };
}

describe('fila GLOBAL de 1 req/5 s (docs/17 §2.3)', () => {
  it('espaça GETs de modalidades DIFERENTES em ≥ 5 s (relogio falso)', async () => {
    const source = fakeSources();
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch }));
    expect(summary.ok).toBe(2);
    expect(source.instants.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < source.instants.length; i++) {
      expect(
        source.instants[i]! - source.instants[i - 1]!,
        `GET ${i} espaçado`,
      ).toBeGreaterThanOrEqual(5_000);
    }
    // ambos bootstrap gravaram snapshot de 1 concurso:
    expect(readStatus(ctx.dir, 'megasena')?.lastContest).toBe(FIXTURES.megasena!.contest);
    expect(readStatus(ctx.dir, 'quina')?.lastContest).toBe(FIXTURES.quina!.contest);
  });

  it('GlobalRateLimiter: primeira aquisição não espera; a seguinte espera o slot', async () => {
    const limiter = new GlobalRateLimiter(fakeNow, fakeSleep, 5_000);
    const t0 = currentClock;
    await limiter.acquire();
    expect(currentClock).toBe(t0);
    await limiter.acquire();
    expect(currentClock - t0).toBeGreaterThanOrEqual(5_000);
  });
});

describe('isolamento por modalidade (docs/17 §2.3)', () => {
  it('erro em uma NÃO impede as outras: megasena grava, quina falha', async () => {
    const source = fakeSources({ failIds: ['quina'] });
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch }));
    expect(summary.ok).toBe(1);
    expect(summary.failed).toBe(1);
    // megasena gravou:
    expect(readStatus(ctx.dir, 'megasena')?.health).toBe('ok');
    expect(readStatus(ctx.dir, 'megasena')?.lastContest).toBe(FIXTURES.megasena!.contest);
    // quina registrou a falha, isolada:
    const quinaStatus = readStatus(ctx.dir, 'quina');
    expect(quinaStatus?.consecutiveFailures).toBe(1);
    expect(quinaStatus?.errorClass).toBe('network');
    expect(quinaStatus?.health).toBe('retrying');
    expect(quinaStatus?.nextAttemptAt).not.toBeNull();
  });

  it('lock ocupado → pula com errorClass "lock"; status NÃO é regravado; as outras seguem', async () => {
    let releaseHolder: (() => void) | undefined;
    const holder = (async () => {
      const { withLock } = await import('../../src/data/repository/store');
      await withLock(ctx.dir, 'megasena', 'outro-processo', async () => {
        await new Promise<void>((resolve) => {
          releaseHolder = resolve;
        });
      });
    })();
    await new Promise((resolve) => setTimeout(resolve, 20)); // holder adquire o lock
    const source = fakeSources();
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch }));
    releaseHolder?.();
    await holder;
    expect(summary.lock).toBe(1);
    expect(summary.ok).toBe(1); // quina seguiu
    // megasena: status ausente (não regravado) e sem snapshot (nada gravado)
    expect(readStatus(ctx.dir, 'megasena')).toBeUndefined();
    expect(existsSync(join(ctx.dir, 'megasena', 'draws.json'))).toBe(false);
    // evento carrega errorClass 'lock':
    const attempt = ctx.events.find(
      (e) => e.event === 'ingest.attempt' && e.fields.lottery === 'megasena',
    );
    expect(attempt?.fields.errorClass).toBe('lock');
  });
});

describe('windowAttempts (revisão A3): sucesso SEM novidade ZERA; falha incrementa', () => {
  it('GET bem-sucedido sem concurso novo → consecutiveFailures = 0 e windowAttempts = 0', async () => {
    const today = '2026-11-17';
    seedSnapshot('megasena', { nextDrawDate: today, nextContest: 3085 });
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastAttemptAt: brtInstant(today, 20, 25).toISOString(),
      consecutiveFailures: 2,
      windowAttempts: 2,
      health: 'retrying',
      errorClass: 'network',
    });
    currentClock = brtInstant(today, 20, 45).getTime(); // vencido (due = 20:35)
    const source = fakeSources(); // latest = 3084: nada novo
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.ok).toBe(1);
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.consecutiveFailures).toBe(0);
    expect(status?.windowAttempts).toBe(0);
    expect(status?.health).toBe('ok');
    expect(status?.errorClass).toBeNull();
  });

  it('falha dentro da janela → consecutiveFailures +1 e windowAttempts +1', async () => {
    const today = '2026-11-17';
    seedSnapshot('megasena', { nextDrawDate: today, nextContest: 3085 });
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastAttemptAt: brtInstant(today, 20, 25).toISOString(),
      consecutiveFailures: 2,
      windowAttempts: 2,
      health: 'retrying',
      errorClass: 'network',
    });
    currentClock = brtInstant(today, 20, 45).getTime(); // vencido (due = 20:35)
    const source = fakeSources({ failIds: ['megasena'] });
    await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.consecutiveFailures).toBe(3);
    expect(status?.windowAttempts).toBe(3);
    expect(status?.health).toBe('failing'); // 3 falhas
    expect(status?.errorClass).toBe('network');
  });
});

describe('fase partial (revisão A3): janela aberta → latest + refresh-partial', () => {
  it('grava o concurso novo E completa o parcial pendente', async () => {
    const today = '2026-11-17';
    seedSnapshot('megasena', {
      status: 'parcial',
      nextDrawDate: today,
      nextContest: 3085,
    });
    currentClock = brtInstant(today, 20, 30).getTime(); // janela aberta
    const source = fakeSources({ latest: { megasena: 3085 } });
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.ok).toBe(1);
    const stored = JSON.parse(readFileSync(join(ctx.dir, 'megasena', 'draws.json'), 'utf8')) as {
      draws: { contest: number; status: string }[];
    };
    const contests = stored.draws.map((d) => d.contest);
    expect(contests).toContain(3084);
    expect(contests).toContain(3085); // latest + catch-up contíguo
    const partial = stored.draws.find((d) => d.contest === 3084);
    expect(partial?.status).toBe('completo'); // refresh-partial completou
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.lastPartialRefreshAt).not.toBeNull();
    expect(status?.lastContest).toBe(3085);
  });

  it('fora da janela: ação refresh-partial (só o parcial, 30 min)', async () => {
    seedSnapshot('megasena', {
      status: 'parcial',
      nextDrawDate: '2026-11-19',
      nextContest: 3085,
    });
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastAttemptAt: brtInstant('2026-11-17', 20, 0).toISOString(),
      phase: 'partial',
    });
    currentClock = brtInstant('2026-11-17', 20, 35).getTime(); // âncora 20:00 + 30 min vencida
    const source = fakeSources();
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.ok).toBe(1);
    const attempt = ctx.events.find(
      (e) => e.event === 'ingest.attempt' && e.fields.lottery === 'megasena',
    );
    expect(attempt?.fields.action).toBe('refresh-partial');
  });
});

describe('circuit-breaker no tick (docs/17 §2.3)', () => {
  it('403 em todas as fontes → errorClass "blocked", health "blocked", log ingest.circuit', async () => {
    const source = fakeSources({ status403: true });
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.failed).toBe(1);
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.errorClass).toBe('blocked');
    expect(status?.health).toBe('blocked');
    expect(
      ctx.events.some((e) => e.event === 'ingest.circuit' && e.fields.outcome === 'blocked'),
    ).toBe(true);
  });

  it('gap-too-large: atraso > 50 → errorClass "gap-too-large" e backoff no nextAttemptAt', async () => {
    seedSnapshot('megasena', { nextDrawDate: '2026-11-12', nextContest: 3085 }); // janela PERDIDA → catch-up
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastAttemptAt: brtInstant('2026-11-17', 19, 30).toISOString(),
      consecutiveFailures: 1, // backoff já ativo (log ingest.backoff no plano)
    });
    const source = fakeSources({ latest: { megasena: 3200 } }); // gap 116 > 50
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.failed).toBe(1);
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.errorClass).toBe('gap-too-large');
    expect(status?.consecutiveFailures).toBe(2); // 1 (seed) + 1 (falha do tick)
    expect(
      ctx.events.some((e) => e.event === 'ingest.backoff' && e.fields.lottery === 'megasena'),
    ).toBe(true);
  });
});

describe('skip "not-due" e runTick (códigos de saída)', () => {
  it('modalidade vencida (dueAt futuro): zero GET, status intacto', async () => {
    seedSnapshot('megasena', { nextDrawDate: '2026-11-19', nextContest: 3085 });
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastDailyCheckAt: brtInstant('2026-11-17', 9, 5).toISOString(),
    });
    const source = fakeSources();
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.notDue).toBe(1);
    expect(summary.attempted).toBe(0);
    expect(source.urls).toHaveLength(0); // SEM rede
  });

  it('runTick: nada vencido → 0; todas as tentativas falharam → 2', async () => {
    seedSnapshot('megasena', { nextDrawDate: '2026-11-19', nextContest: 3085 });
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastDailyCheckAt: brtInstant('2026-11-17', 9, 5).toISOString(),
    });
    expect(
      await runTick(baseOptions({ fetchFn: fakeSources().fetch, lotteries: ['megasena'] })),
    ).toBe(0);
    // cenário vencido com fonte fora: janela de hoje, sem tentativa ainda
    rmSync(join(ctx.dir, 'megasena'), { recursive: true, force: true });
    seedSnapshot('megasena', { nextDrawDate: '2026-11-17', nextContest: 3085 });
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      lastDailyCheckAt: brtInstant('2026-11-17', 9, 5).toISOString(),
    });
    currentClock = brtInstant('2026-11-17', 20, 5).getTime(); // janela aberta
    expect(
      await runTick(
        baseOptions({
          fetchFn: fakeSources({ failIds: ['megasena'] }).fetch,
          lotteries: ['megasena'],
        }),
      ),
    ).toBe(2);
  });

  it('logs obrigatórios presentes: ingest.tick, ingest.attempt, ingest.summary', async () => {
    const source = fakeSources();
    await tickOnce(baseOptions({ fetchFn: source.fetch }));
    for (const event of ['ingest.tick', 'ingest.attempt', 'ingest.summary']) {
      expect(
        ctx.events.some((e) => e.event === event),
        event,
      ).toBe(true);
    }
  });
});

describe('D69: parada global em anti-bot no tick (docs/17 §2.3; regra 7)', () => {
  it('403 em uma modalidade PARA O TICK INTEIRO; status blocked e retomada em ~6 h', async () => {
    const source = fakeSources({ status403: true });
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch }));
    expect(summary.antiBot).toBe(true);
    expect(summary.failed).toBe(1);
    // O TICK INTEIRO parou: quina (segunda da lista) NÃO foi tentada:
    expect(existsSync(join(ctx.dir, 'quina', 'status.json'))).toBe(false);
    // megasena: blocked, com retomada só após as 6 h do circuito:
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.errorClass).toBe('blocked');
    expect(status?.health).toBe('blocked');
    expect(status?.retryAfterAt).not.toBeNull();
    const retryMs = Date.parse(status?.retryAfterAt ?? '');
    expect(retryMs - currentClock).toBeGreaterThanOrEqual(6 * 60 * 60_000 - 60_000);
    expect(status?.nextAttemptAt).toBe(status?.retryAfterAt);
    // log D69 do tick:
    expect(
      ctx.events.some((e) => e.event === 'ingest.anti_bot_stop' && e.fields.phase === 'tick'),
    ).toBe(true);
    // circuito registrou blocked no host:
    expect(
      ctx.events.some((e) => e.event === 'ingest.circuit' && e.fields.outcome === 'blocked'),
    ).toBe(true);
  });

  it('runTick: anti-bot → exit 2 mesmo com outra modalidade ok antes do sinal', async () => {
    // DIRETÓRIO NOVO: megasena ok (200) e quina 403 no MESMO tick → exit 2.
    const dir2 = mkdtempSync(join(tmpdir(), 'ingest-tick-ab-'));
    const failing = async (url: string): Promise<FetchResult> => {
      if (url.includes('/quina')) {
        return { status: 403, body: 'Forbidden', sha256: 'a'.repeat(64) };
      }
      const body = fixtureBody('megasena');
      const match = /\/(\d+)$/.exec(url);
      const contest = match ? Number(match[1]) : 3084;
      const cloned = { ...(JSON.parse(body) as Record<string, unknown>), numero: contest };
      return { status: 200, body: JSON.stringify(cloned), sha256: 'b'.repeat(64) };
    };
    expect(
      await runTick(
        baseOptions({ dataDir: dir2, fetchFn: failing, lotteries: ['megasena', 'quina'] }),
      ),
    ).toBe(2);
    rmSync(dir2, { recursive: true, force: true });
  });
});

describe('SIGTERM limpo (docs/17 §2.1): tentativa em curso TERMINA, lock liberado, saída 0', () => {
  it('sinal durante a tentativa: a passada conclui, grava status e sai 0', async () => {
    let requestStop: () => void = () => {};
    let releaseFetch: ((value: FetchResult) => void) | undefined;
    const slowFetch = (): Promise<FetchResult> =>
      new Promise<FetchResult>((resolve) => {
        releaseFetch = resolve;
      });
    const daemon = runDaemon(baseOptions({ fetchFn: slowFetch, lotteries: ['megasena'] }), {
      onSignal: (cb) => {
        requestStop = cb;
      },
    });
    // aguarda a tentativa começar (ingest.tick da modalidade):
    for (let i = 0; i < 200; i++) {
      if (
        ctx.events.some(
          (e) =>
            e.event === 'ingest.tick' &&
            e.fields.lottery === 'megasena' &&
            e.fields.phase === 'bootstrap',
        )
      ) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    // cede o event loop: o daemon precisa progredir até o fetch pendente
    // (senão releaseFetch ainda é undefined — corrida de microtasks):
    await new Promise((resolve) => setTimeout(resolve, 20));
    requestStop(); // SIGTERM durante a requisição
    expect(typeof releaseFetch).toBe('function'); // o fetch EM CURSO existe
    releaseFetch?.({
      status: 200,
      body: fixtureBody('megasena'),
      sha256: 'b'.repeat(64),
    });
    const code = await daemon;
    expect(code).toBe(0); // encerramento LIMPO
    // a requisição foi concluída: snapshot e status gravados, lock liberado:
    expect(existsSync(join(ctx.dir, 'megasena', 'draws.json'))).toBe(true);
    expect(readStatus(ctx.dir, 'megasena')?.lastSuccessAt).not.toBeNull();
    expect(existsSync(join(ctx.dir, 'megasena', '.lock'))).toBe(false);
    expect(ctx.events.some((e) => e.event === 'ingest.tick' && e.fields.daemon === 'stopped')).toBe(
      true,
    );
  });

  it('daemon dorme até o nextAttemptAt e faz o próximo tick (laço)', async () => {
    const source = fakeSources();
    let requestStop: () => void = () => {};
    const daemon = runDaemon(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }), {
      onSignal: (cb) => {
        requestStop = cb;
      },
    });
    // espera o 2º tick (o 1º faz bootstrap; o nextAttemptAt (catch-up, 30 min)
    // é alcançado pela espera FALSA, que avança o relógio sem custo real).
    // O run.ts também emite `ingest.summary` interno: conta só o do TICK
    // (tem o campo `notDue`).
    const tickSummaries = (): number =>
      ctx.events.filter((e) => e.event === 'ingest.summary' && e.fields.notDue !== undefined)
        .length;
    for (let i = 0; i < 400 && tickSummaries() < 2; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    requestStop();
    expect(await daemon).toBe(0);
    expect(tickSummaries()).toBeGreaterThanOrEqual(2);
    // 2º tick: bootstrap não repete (snapshot já existe; catch-up agendado):
    const attempts = ctx.events.filter(
      (e) => e.event === 'ingest.attempt' && e.fields.lottery === 'megasena',
    );
    expect(attempts.length).toBeGreaterThanOrEqual(2);
  });
});

describe('revisão adm-eng (A5): classes de erro e 429', () => {
  it('todos os hosts com circuito ABERTO (falha de rede) → errorClass "network", NÃO "blocked"', async () => {
    seedSnapshot('megasena', { nextDrawDate: '2026-11-17' });
    const until = new Date(currentClock + 10 * 60_000).toISOString();
    const open = { failures: 5, state: 'open' as const, openUntil: until };
    writeStatus(ctx.dir, 'megasena', {
      ...defaultStatus('megasena', fakeNow()),
      circuit: {
        'servicebus2.caixa.gov.br': open,
        'servicebus3.caixa.gov.br': open,
        'api.guidi.dev.br': open,
        // 4ª falha: a próxima (HTTP 500) abre o último host → todos `open`.
        'loteriascaixa-api.herokuapp.com': { failures: 4, state: 'closed', openUntil: null },
      },
    });
    const source = fakeSources({ failIds: ['megasena'] });
    const summary = await tickOnce(baseOptions({ fetchFn: source.fetch, lotteries: ['megasena'] }));
    expect(summary.failed).toBe(1);
    expect(source.urls.every((u) => u.includes('loteriascaixa-api'))).toBe(true);
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.circuit['loteriascaixa-api.herokuapp.com']?.state).toBe('open');
    expect(status?.errorClass).toBe('network');
    expect(status?.health).not.toBe('blocked');
  });

  it('429 em todas as fontes → retryAfterAt conservador (+15 min) e próxima tentativa respeita', async () => {
    seedSnapshot('megasena', { nextDrawDate: '2026-11-17' });
    const fetch = async (): Promise<FetchResult> => ({
      status: 429,
      body: '',
      sha256: 'a'.repeat(64),
    });
    await tickOnce(baseOptions({ fetchFn: fetch, lotteries: ['megasena'] }));
    const status = readStatus(ctx.dir, 'megasena');
    expect(status?.retryAfterAt).toBeDefined();
    const retryAt = Date.parse(status!.retryAfterAt!);
    expect(retryAt).toBeGreaterThanOrEqual(
      brtInstant('2026-11-17', 20, 0).getTime() + RETRY_AFTER_FALLBACK_MS,
    );
    expect(Date.parse(status!.nextAttemptAt!)).toBeGreaterThanOrEqual(retryAt);
    expect(status?.errorClass).not.toBe('blocked');
  });
});
