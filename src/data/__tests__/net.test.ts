/**
 * Testes do guardião de rede (net.ts; achado MEDIO do auditor-seg, docs/13
 * "Auditoria da correção de atualização"):
 *
 * 1. O espaçamento global de 1 req/5 s vale para TODOS os GETs da CLI,
 *    inclusive ENTRE fontes da cadeia de UM concurso (antes, a cadeia
 *    tentava até 4 fontes em rajada, sem espera) — medido no relógio falso.
 * 2. HTTP 403/captcha BLOQUEIA o host para o resto da execução: o mesmo
 *    host NÃO é tentado de novo (nem no próximo concurso do catch-up); as
 *    outras fontes são tentadas respeitando o espaçamento.
 * 3. 403 em TODAS as fontes → nenhuma gravação, exit 2 e log
 *    `ingest.all_sources_blocked`.
 * 4. Comandos diretos (`latest`, `contest`) preservam comportamento/exit
 *    codes — só ganham espaçamento/parada (regressão via run.ts).
 *
 * Sem rede: fonte falsa por hostname; relógio/espera injetados (a espera
 * avança o relógio falso).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { CliOptions, IngestLog } from '../ingest/run';
import { CATCH_UP_SPACING_MS, runContest, runLatest } from '../ingest/run';
import { ALLOWED_SOURCES } from '../sources/hosts';

const REPO = process.cwd();

/** Corpo REAL da fixture 3084 (base das fontes falsas). */
function megaFixtureBody(): string {
  return readFileSync(join(REPO, 'tests/fixtures/megasena/3084.caixa.json'), 'utf8');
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

  it('403 na CAIXA: o host BLOQUEIA (não repete na execução); guidi segue com espaçamento', async () => {
    const chain = fakeChain({ [CAIXA1]: 403, [CAIXA2]: 403 }, 3086);
    // snapshot 3084 + latest 3086: latest + catch-up (3085, 3086) = 2 concursos × cadeia
    const seed = fakeChain({}, 3084);
    await runLatest(options(), seed.fetch); // grava 3084 (bootstrap)
    events.length = 0;
    chain.gets.length = 0;
    const code = await runLatest(options(), chain.fetch); // latest → guidi; catch-up → guidi
    expect(code).toBe(0);
    const hosts = chain.gets.map((g) => new URL(g.url).hostname);
    // caixaPrimary NUNCA mais depois do primeiro 403; caixaSecondary também
    // (403 no primeiro concurso da cadeia bloqueia os dois para a execução):
    expect(hosts.filter((h) => h === CAIXA1).length).toBe(1);
    expect(hosts.filter((h) => h === CAIXA2).length).toBe(1);
    // as outras fontes foram tentadas (guidi cobre latest + catch-up):
    expect(hosts.filter((h) => h === GUIDI).length).toBeGreaterThanOrEqual(3);
    // espaçamento global respeitado em todos os GETs:
    for (let i = 1; i < chain.gets.length; i++) {
      expect(chain.gets[i]!.at - chain.gets[i - 1]!.at).toBeGreaterThanOrEqual(CATCH_UP_SPACING_MS);
    }
    // circuito registrado com blocked (log ingest.circuit):
    expect(events.some((e) => e.event === 'ingest.circuit' && e.fields.outcome === 'blocked')).toBe(
      true,
    );
  });

  it('403 em TODAS as fontes → exit 2, log all_sources_blocked, nada gravado', async () => {
    const chain = fakeChain({ [CAIXA1]: 403, [CAIXA2]: 403, [GUIDI]: 403, [HEROKU]: 403 });
    const code = await runLatest(options(), chain.fetch);
    expect(code).toBe(2); // EXIT_ALL_SOURCES_FAILED (comportamento preservado)
    expect(events.some((e) => e.event === 'ingest.all_sources_blocked')).toBe(true);
    // nenhuma gravação (nada de snapshot: nem diretório da modalidade):
    expect(existsSync(join(dir, 'megasena', 'draws.json'))).toBe(false);
  });

  it('contest: mesma cadeia espaçada e 403 → passa para a próxima fonte', async () => {
    const chain = fakeChain({ [CAIXA1]: 403, [CAIXA2]: 403 });
    const code = await runContest(options(), 3084, chain.fetch);
    expect(code).toBe(0); // guidi atende
    const hosts = chain.gets.map((g) => new URL(g.url).hostname);
    expect(hosts[0]).toBe(CAIXA1);
    expect(hosts).toContain(GUIDI);
    expect(chain.gets[1]!.at - chain.gets[0]!.at).toBeGreaterThanOrEqual(CATCH_UP_SPACING_MS);
    expect(chain.gets[2]!.at - chain.gets[1]!.at).toBeGreaterThanOrEqual(CATCH_UP_SPACING_MS);
  });

  it('espaçamento padrão em produção é 5 s (constante)', () => {
    expect(CATCH_UP_SPACING_MS).toBe(5_000);
  });
});
