/**
 * Testes do guardião de rede (net.ts; achado MEDIO do auditor-seg, docs/13
 * "Auditoria da correção de atualização"):
 *
 * 1. O espaçamento global de 1 req/5 s vale para TODOS os GETs da CLI,
 *    inclusive ENTRE fontes da cadeia de UM concurso (antes, a cadeia
 *    tentava até 4 fontes em rajada, sem espera) — medido no relógio falso.
 * 2. D69 (parada global em anti-bot): o PRIMEIRO 403/captcha/ShieldSquare
 *    em qualquer fonte PARA A EXECUÇÃO INTEIRA — nenhuma outra fonte nem
 *    concurso é tentado, nada é persistido a partir da resposta, sai com
 *    código 2 e log `ingest.anti_bot_stop` (lottery, contest de retomada e
 *    host). 5xx/timeout/rede/429 continuam com fallback/espaçamento.
 * 3. Teto do backfill por execução: `end − start + 1 ≤ 50` (janela do
 *    manager; D36) → exit 64.
 * 4. LIMITAÇÃO D23 (observação do manager no backfill real): com snapshot
 *    NÃO vazio, a janela tem de ser ADJACENTE (start = lastContest+1 ou
 *    end = firstContest−1) ou contida nela; senão exit 64 + log
 *    `backfill.janela_nao_adjacente` ANTES de qualquer GET.
 * 5. Backfill persiste INCREMENTALMENTE (a cada 10; achado 2990).
 * 6. Comandos diretos (`latest`, `contest`) preservam comportamento/exit
 *    codes — só ganham espaçamento/parada (regressão via run.ts).
 *
 * Sem rede: fonte falsa por hostname; relógio/espera injetados (a espera
 * avança o relógio falso).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Draw } from '../../lotteries/core/types';
import { getById } from '../../lotteries/core/registry';
import type { CliOptions, IngestLog } from '../ingest/run';
import {
  BACKFILL_MAX_CONTESTS,
  BACKFILL_PERSIST_EVERY,
  CATCH_UP_SPACING_MS,
  runBackfill,
  runContest,
  runLatest,
} from '../ingest/run';
import { writeSnapshot, readExisting } from '../repository/store';
import { ALLOWED_SOURCES } from '../sources/hosts';
import type { FetchResult } from '../sources/http';

const REPO = process.cwd();

/** Corpo REAL da fixture 3084 (base das fontes falsas). */
function megaFixtureBody(): string {
  return readFileSync(join(REPO, 'tests/fixtures/megasena/3084.caixa.json'), 'utf8');
}

/** Snapshot real da Mega com o `contest` pedido (semente dos testes). */
function seedMegaSnapshot(contest: number): void {
  const meta = JSON.parse(
    readFileSync(join(REPO, 'tests/fixtures/megasena/3084.caixa.meta.json'), 'utf8'),
  ) as { url: string; fetchedAt: string };
  const draw = getById('megasena')!.adapt!(JSON.parse(megaFixtureBody()) as unknown, {
    kind: 'caixa-oficial',
    url: meta.url,
    fetchedAt: meta.fetchedAt,
    verifiedOfficial: true,
  });
  const ajustado = { ...(draw as unknown as Draw), contest };
  writeSnapshot(dir, 'megasena', [ajustado], {
    lastFetchedAt: meta.fetchedAt,
    checkedAt: meta.fetchedAt,
    partialContests: [],
    unverifiedContests: [],
    command: 'ingest',
  });
}

interface FakeChain {
  /** GETs: url + instante (relógio falso). */
  gets: { url: string; at: number }[];
  fetch: (url: string) => Promise<{ status: number; body: string; sha256: string }>;
}

/**
 * Fonte falsa por HOSTNAME: `statusByHost` dá o HTTP de cada host; hosts
 * com 200 servem a fixture da Mega com o numero pedido (contest ou latest).
 */
function fakeChain(statusByHost: Partial<Record<string, number>>, latest = 3084): FakeChain {
  const gets: { url: string; at: number }[] = [];
  return {
    gets,
    fetch: async (url: string) => {
      gets.push({ url, at: clock.current }); // instante no relógio falso
      const host = new URL(url).hostname;
      const status = statusByHost[host] ?? 200;
      if (status !== 200) {
        return { status, body: status === 403 ? 'Forbidden' : 'erro', sha256: 'a'.repeat(64) };
      }
      const match = /\/(\d+)$/.exec(url);
      const contest = match ? Number(match[1]) : latest;
      const cloned = {
        ...(JSON.parse(megaFixtureBody()) as Record<string, unknown>),
        numero: contest,
      };
      return { status: 200, body: JSON.stringify(cloned), sha256: 'b'.repeat(64) };
    },
  };
}

let dir = '';
const clock = { current: 0 };
const fakeNow = (): Date => new Date(clock.current);
const fakeSleep = async (ms: number): Promise<void> => {
  clock.current += ms;
};
const events: { event: string; fields: Record<string, unknown> }[] = [];
const log: IngestLog = (event, fields = {}) => {
  events.push({ event, fields });
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'net-guard-'));
  clock.current = Date.parse('2026-11-17T20:00:00Z');
  events.length = 0;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function options(overrides: Partial<CliOptions> = {}): CliOptions {
  return {
    dataDir: dir,
    lottery: 'megasena',
    dryRun: false,
    clock: { now: fakeNow, sleep: fakeSleep, spacingMs: CATCH_UP_SPACING_MS },
    log,
    ...overrides,
  };
}

/** Hosts da cadeia, na ordem D26. */
const CAIXA1 = new URL(ALLOWED_SOURCES.caixaPrimary).hostname;
const CAIXA2 = new URL(ALLOWED_SOURCES.caixaSecondary).hostname;
const GUIDI = new URL(ALLOWED_SOURCES.communityGuidi).hostname;
const HEROKU = new URL(ALLOWED_SOURCES.communityLoteriasApi).hostname;

describe('guarda de rede na cadeia de fontes (net.ts + run.ts)', () => {
  it('latest: ESPAÇA cada fonte da cadeia em ≥ 5 s (antes: rajada sem espera)', async () => {
    // CAIXA (2 hosts) falha com 500; guidi responde: 3 GETs encadeados.
    const chain = fakeChain({ [CAIXA1]: 500, [CAIXA2]: 500 });
    const code = await runLatest(options({ sources: undefined }), chain.fetch);
    expect(code).toBe(0); // guidi atende o bootstrap
    const urls = chain.gets.map((g) => new URL(g.url).hostname);
    expect(urls).toEqual([CAIXA1, CAIXA2, GUIDI]); // cadeia inteira, em ordem
    for (let i = 1; i < chain.gets.length; i++) {
      expect(chain.gets[i]!.at - chain.gets[i - 1]!.at, `GET ${i}`).toBeGreaterThanOrEqual(
        CATCH_UP_SPACING_MS,
      );
    }
  });

  it('403 na CAIXA (D69): a EXECUÇÃO INTEIRA para — nenhuma outra fonte, exit 2, nada gravado', async () => {
    const chain = fakeChain({ [CAIXA1]: 403, [CAIXA2]: 403, [GUIDI]: 200 });
    const code = await runLatest(options(), chain.fetch); // bootstrap: vazio
    expect(code).toBe(2); // EXIT_ALL_SOURCES_FAILED (parada global D69)
    const hosts = chain.gets.map((g) => new URL(g.url).hostname);
    // PRIMEIRO 403 → execução inteira para: nem caixaSecondary, nem guidi:
    expect(hosts).toEqual([CAIXA1]);
    // log D69 com lottery, contest de retomada (sem snapshot → null) e host:
    const stop = events.find((e) => e.event === 'ingest.anti_bot_stop');
    expect(stop).toBeDefined();
    expect(stop?.fields.host).toBe(CAIXA1);
    expect(stop?.fields.resumeContest).toBeNull();
    // circuito registra o bloqueio (6 h):
    expect(events.some((e) => e.event === 'ingest.circuit' && e.fields.outcome === 'blocked')).toBe(
      true,
    );
    // nada persistido a partir da resposta anti-bot:
    expect(existsSync(join(dir, 'megasena', 'draws.json'))).toBe(false);
  });

  it('403 no MEIO do catch-up (D69): para o catch-up; os concursos ANTERIORES persistem; exit 2', async () => {
    const seed = fakeChain({}, 3084);
    await runLatest(options(), seed.fetch); // grava 3084 (bootstrap)
    events.length = 0;
    // latest OK pela caixa (3090); catch-up: 3085 (200) → 3086 (403) → para:
    const gets: { url: string; at: number }[] = [];
    const chain = {
      gets,
      fetch: async (url: string): Promise<FetchResult> => {
        gets.push({ url, at: clock.current });
        const body = megaFixtureBody();
        const match = /\/(\d+)$/.exec(url);
        if (match && Number(match[1]) === 3086) {
          return { status: 403, body: 'Forbidden', sha256: 'a'.repeat(64) };
        }
        const contest = match ? Number(match[1]) : 3090;
        const cloned = { ...(JSON.parse(body) as Record<string, unknown>), numero: contest };
        return { status: 200, body: JSON.stringify(cloned), sha256: 'b'.repeat(64) };
      },
    };
    const code = await runLatest(options(), chain.fetch);
    expect(code).toBe(2);
    // a parada foi NO CATCH-UP (3086), não no latest:
    const stop = events.find((e) => e.event === 'ingest.anti_bot_stop');
    expect(stop?.fields.resumeContest).toBe(3086);
    // os concursos ANTERIORES ao sinal persistiram (3085; contíguo):
    const stored = JSON.parse(readFileSync(join(dir, 'megasena', 'draws.json'), 'utf8')) as {
      draws: { contest: number }[];
    };
    expect(stored.draws.map((d) => d.contest)).toEqual([3084, 3085]);
  });

  it('403 em TODAS as fontes → a parada é no PRIMEIRO 403 (exit 2, log, nada gravado)', async () => {
    const chain = fakeChain({ [CAIXA1]: 403, [CAIXA2]: 403, [GUIDI]: 403, [HEROKU]: 403 });
    const code = await runLatest(options(), chain.fetch);
    expect(code).toBe(2); // EXIT_ALL_SOURCES_FAILED (comportamento preservado)
    const hosts = chain.gets.map((g) => new URL(g.url).hostname);
    expect(hosts).toEqual([CAIXA1]); // parada no primeiro sinal (D69)
    expect(events.some((e) => e.event === 'ingest.anti_bot_stop')).toBe(true);
    // nenhuma gravação (nada de snapshot: nem diretório da modalidade):
    expect(existsSync(join(dir, 'megasena', 'draws.json'))).toBe(false);
  });

  it('contest: 403 → parada global imediata (sem guidi), exit 2', async () => {
    const chain = fakeChain({ [CAIXA1]: 403, [CAIXA2]: 403, [GUIDI]: 200 });
    const code = await runContest(options(), 3084, chain.fetch);
    expect(code).toBe(2); // antes: guidi atendia; D69 para a execução inteira
    const hosts = chain.gets.map((g) => new URL(g.url).hostname);
    expect(hosts).toEqual([CAIXA1]);
    expect(events.some((e) => e.event === 'ingest.anti_bot_stop')).toBe(true);
  });

  it('teto do backfill (janela do manager/D36): end−start+1 > 50 → exit 64', async () => {
    const chain = fakeChain({});
    const code = await runBackfill(options(), 1, 51, chain.fetch); // 51 > 50
    expect(code).toBe(64); // EXIT_USAGE
    expect(events.some((e) => e.event === 'backfill.range_too_large')).toBe(true);
    expect(chain.gets).toHaveLength(0); // nada é buscado
    expect(BACKFILL_MAX_CONTESTS).toBe(50);
  });

  it('LIMITAÇÃO D23: janela NÃO adjacente ao snapshot existente → exit 64, mensagem clara, 0 GETs', async () => {
    // Snapshot com 3084 (fixture); janela 2951..2999 fica DISJUNTA (lacuna):
    seedMegaSnapshot(3084);
    const chain = fakeChain({}, 2999);
    const code = await runBackfill(options(), 2951, 2999, chain.fetch, 0);
    expect(code).toBe(64); // EXIT_USAGE (uso inválido, antes de qualquer GET)
    const aviso = events.find((e) => e.event === 'backfill.janela_nao_adjacente');
    expect(aviso).toBeDefined();
    expect(aviso?.fields.snapshot).toEqual({ firstContest: 3084, lastContest: 3084 });
    expect(String(aviso?.fields.note)).toContain('ADJACENTE');
    expect(chain.gets).toHaveLength(0); // nada é buscado
    // snapshot intacto:
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('janela ADJACENTE (start = lastContest+1) roda normalmente; contida é idempotente', async () => {
    seedMegaSnapshot(3084);
    // adjacente: 3085..3086 → roda (2 GETs de concurso + latest por fonte...):
    const adjacente = fakeChain({}, 3086);
    const codeA = await runBackfill(options(), 3085, 3086, adjacente.fetch, 0);
    expect(codeA).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084, 3085, 3086]);
    events.length = 0;
    // contida (3084 já completo): idempotente, 0 GETs de concurso:
    const contida = fakeChain({}, 3084);
    const codeB = await runBackfill(options(), 3084, 3084, contida.fetch, 0);
    expect(codeB).toBe(0);
    expect(contida.gets.filter((g) => /\/\d+$/.test(g.url))).toHaveLength(0);
  });

  it('backfill PERSISTE INCREMENTALMENTE (a cada 10): rejeição no meio não perde o validado', async () => {
    // Janela 1..12; o concurso 11 vem com payload REJEITADO (falha fechada).
    // Com o lote de gravação em 10, os concursos 1..10 JÁ estão no disco
    // quando a rejeição interrompe (antes: lote de 50 → tudo era perdido).
    let gets = 0;
    const fetch = async (url: string): Promise<FetchResult> => {
      gets += 1;
      const match = /\/(\d+)$/.exec(url);
      const contest = match ? Number(match[1]) : 3084;
      const body = JSON.parse(megaFixtureBody()) as Record<string, unknown>;
      if (contest === 11) {
        return {
          status: 200,
          body: JSON.stringify({ ...body, tipoJogo: 'OUTRO_JOGO' }), // schema rejeita
          sha256: 'c'.repeat(64),
        };
      }
      return {
        status: 200,
        body: JSON.stringify({ ...body, numero: contest }),
        sha256: 'b'.repeat(64),
      };
    };
    await expect(runBackfill(options(), 1, 12, fetch, 0)).rejects.toThrow(/11/);
    expect(gets).toBe(11); // parou no 11 (fail-closed; o 12 nunca foi buscado)
    // incremental: 1..10 persistidos ANTES da rejeição; 11/12 ausentes:
    const stored = JSON.parse(readFileSync(join(dir, 'megasena', 'draws.json'), 'utf8')) as {
      draws: { contest: number }[];
    };
    expect(stored.draws.map((d) => d.contest)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // log do lote parcial:
    expect(events.some((e) => e.event === 'backfill.parcial' && e.fields.ate === 10)).toBe(true);
    expect(BACKFILL_PERSIST_EVERY).toBe(10);
  });

  it('espaçamento padrão em produção é 5 s (constante)', () => {
    expect(CATCH_UP_SPACING_MS).toBe(5_000);
  });
});
