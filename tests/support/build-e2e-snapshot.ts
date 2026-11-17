/**
 * Helper de teste (B1, docs/09 §8; estendido no PR da Quina, no PR da
 * Lotofácil e no PR da Lotomania, docs/15 §8): gera snapshots REAIS em
 * `dataDir` (default `.data-e2e/`) a partir das fixtures REAIS de
 * `tests/fixtures/megasena` (3080–3084), da Quina (7164), da Lotofácil (3826)
 * e da Lotomania (2997), usando o MESMO store de produção do L5 (lock O_EXCL,
 * escrita atômica tmp+fsync+rename, manifesto sha256, `generator.cli '1'`).
 *
 * A Quina, a Lotofácil e a Lotomania têm fixtures esparsas (1, …), então o
 * snapshot de E2E de cada uma usa UM concurso real contíguo — docs/12 §6: "um
 * snapshot de 1 concurso, gerado pelo store a partir de F1, é contíguo e vale
 * para o E2E".
 *
 * NÃO importa nada fora de `src/data` e `src/lotteries`. NUNCA use este
 * helper em produção — o volume de produção é o `$DATA_DIR` real.
 *
 * Uso (op-front, E2E):
 *   import { buildE2eSnapshot } from '../../support/build-e2e-snapshot';
 *   const snapshot = await buildE2eSnapshot('.data-e2e');
 *   // e rode o Next/Playwright com DATA_DIR='.data-e2e'.
 *
 * Estados do E2E (determinismo, D28):
 *   - getByNumber(3080..3084), getByNumber(7164), getByNumber(3826) e
 *     getByNumber(2997): SEMPRE `ok` (passado).
 *   - getByNumber fora da faixa: `not-found` (determinístico).
 *   - getLatest/listRange(1): dado REAL datado — o estado pode ser `ok` OU
 *     `stale` conforme a data corrente. O teste deve ACEITAR OS DOIS estados.
 *     NUNCA asserte números que não estejam nos fixtures.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { adaptCaixaMegaSena } from '../../src/lotteries/megasena/adapter';
import { adaptCaixaQuina } from '../../src/lotteries/quina/adapter';
import { adaptCaixaLotofacil } from '../../src/lotteries/lotofacil/adapter';
import { adaptCaixaLotomania } from '../../src/lotteries/lotomania/adapter';
import type { Draw, DrawSource, LotteryId } from '../../src/lotteries/core/types';
import { writeSnapshot, withLock } from '../../src/data/repository/store';
import { writeStatus } from '../../src/data/ingest/status';

const FIXTURES_DIR = join('tests', 'fixtures', 'megasena');
const FIXTURES_QUINA_DIR = join('tests', 'fixtures', 'quina');
const FIXTURES_LOTOFACIL_DIR = join('tests', 'fixtures', 'lotofacil');
const FIXTURES_LOTOMANIA_DIR = join('tests', 'fixtures', 'lotomania');
/** Faixa contínua 3080–3084 (fixtures reais capturadas em 2026-11-12). */
export const E2E_CONTEST_RANGE = { first: 3080, last: 3084 } as const;
/** Concurso real único do snapshot de E2E da Quina (10/11/2026). */
export const E2E_QUINA_CONTEST = 7164 as const;
/** Concurso real único do snapshot de E2E da Lotofácil (10/11/2026). */
export const E2E_LOTOFACIL_CONTEST = 3826 as const;
/** Concurso real único do snapshot de E2E da Lotomania (09/11/2026). */
export const E2E_LOTOMANIA_CONTEST = 2997 as const;

export interface E2eSnapshotResult {
  dataDir: string;
  firstContest: number;
  lastContest: number;
  count: number;
  /** Concurso do snapshot real da Quina (docs/15 §8). */
  quinaContest: number;
  /** Concurso do snapshot real da Lotofácil (PR 2 do 3.1-5). */
  lotofacilContest: number;
  /** Concurso do snapshot real da Lotomania (PR 3 do 3.1-5). */
  lotomaniaContest: number;
}

function loadFixtureDraws(fixturesDir: string): Draw[] {
  const draws: Draw[] = [];
  for (const name of readdirSync(fixturesDir)) {
    const match = /^(\d+)\.caixa\.json$/.exec(name);
    if (!match) continue;
    const body = readFileSync(join(fixturesDir, name), 'utf8');
    const meta = JSON.parse(
      readFileSync(join(fixturesDir, name.replace(/\.json$/, '.meta.json')), 'utf8'),
    ) as { url: string; fetchedAt: string; sha256: string };
    draws.push(
      adaptCaixaMegaSena(
        JSON.parse(body) as unknown,
        {
          kind: 'caixa-oficial',
          url: meta.url,
          fetchedAt: meta.fetchedAt,
          verifiedOfficial: true,
          sha256: meta.sha256,
        },
        { nowIso: new Date().toISOString() },
      ),
    );
  }
  return draws
    .sort((a, b) => a.contest - b.contest)
    .filter((d) => d.contest >= E2E_CONTEST_RANGE.first && d.contest <= E2E_CONTEST_RANGE.last);
}

type MetaFixture = { url: string; fetchedAt: string; sha256: string };

/** Concurso real único (modalidade com fixtures esparsas), com proveniência. */
function loadSingleDraw(
  fixturesDir: string,
  contest: number,
  adapt: (raw: unknown, source: DrawSource, opts?: { nowIso?: string }) => Draw,
): Draw {
  const name = `${contest}.caixa.json`;
  const body = readFileSync(join(fixturesDir, name), 'utf8');
  const meta = JSON.parse(
    readFileSync(join(fixturesDir, name.replace(/\.json$/, '.meta.json')), 'utf8'),
  ) as MetaFixture;
  const source: DrawSource = {
    kind: 'caixa-oficial',
    url: meta.url,
    fetchedAt: meta.fetchedAt,
    verifiedOfficial: true,
    sha256: meta.sha256,
  };
  return adapt(JSON.parse(body) as unknown, source, { nowIso: new Date().toISOString() });
}

/**
 * Status.json de E2E (docs/17 §3.3: "E2E com status fixture em `.data-e2e`,
 * gerado pelo helper, nunca dado inventado"): os carimbos vêm da PROVENIÊNCIA
 * real da fixture (`meta.json → fetchedAt`, data da captura oficial) e o
 * `lastContest` é o concurso real do snapshot. Nenhum relógio do request e
 * nenhum número inventado: o `UpdateStatus` do E2E exibe exatamente isto.
 *
 * VARIAÇÃO (parecer adm-design BAIXA-3): a QUINA leva `health: 'failing'`
 * (fixture de ESTADO do worker; nenhum resultado inventado — o concurso
 * exibido continua o 7164 real e o carimbo é o `lastSuccessAt` REAL da
 * captura), para o selo "Fonte indisponível" e o StaleBanner em modo
 * `contexto` existirem no E2E.
 */
function escreverStatusE2e(
  dataDir: string,
  lottery: LotteryId,
  contest: number,
  fetchedAt: string,
  variacao: 'ok' | 'fonte-falhando' = 'ok',
): void {
  const falhando = variacao === 'fonte-falhando';
  writeStatus(dataDir, lottery, {
    schemaVersion: 1,
    lottery,
    lastAttemptAt: fetchedAt,
    lastSuccessAt: fetchedAt,
    lastNewContestAt: fetchedAt,
    lastContest: contest,
    // Snapshot completo e verificado; estado do worker conforme a variação.
    phase: 'idle',
    health: falhando ? 'failing' : 'ok',
    errorClass: falhando ? 'network' : null,
    consecutiveFailures: falhando ? 2 : 0,
    windowAttempts: 0,
    nextAttemptAt: falhando ? fetchedAt : null,
    lastDailyCheckAt: null,
    lastPartialRefreshAt: null,
    retryAfterAt: null,
    circuit: {},
    updatedAt: fetchedAt,
  });
}

/** Proveniência REAL das modalidades do snapshot de E2E (docs/17 §3.3). */
const FIXTURES_STATUS: readonly { lottery: LotteryId; contest: number; dir: string }[] = [
  { lottery: 'megasena', contest: 3084, dir: 'megasena' },
  { lottery: 'quina', contest: E2E_QUINA_CONTEST, dir: 'quina' },
  { lottery: 'lotofacil', contest: E2E_LOTOFACIL_CONTEST, dir: 'lotofacil' },
  { lottery: 'lotomania', contest: E2E_LOTOMANIA_CONTEST, dir: 'lotomania' },
];

function fetchedAtReal(dir: string, contest: number): string {
  const meta = JSON.parse(
    readFileSync(join('tests', 'fixtures', dir, `${contest}.caixa.meta.json`), 'utf8'),
  ) as { fetchedAt: string };
  return meta.fetchedAt;
}

/**
 * VOLUME SÓ DE STATUS (parecer BAIXA-3): grava APENAS os `status.json` com a
 * proveniência real, sem nenhum `draws.json` — o estado `unavailable` REAL
 * ("Sem dados ainda") para as capturas no servidor auxiliar do E2E.
 */
export async function buildE2eStatusOnlySnapshot(dataDir: string): Promise<void> {
  for (const { lottery, contest, dir } of FIXTURES_STATUS) {
    escreverStatusE2e(dataDir, lottery, contest, fetchedAtReal(dir, contest));
  }
}

/**
 * Gera os snapshots do E2E em `dataDir` (default `.data-e2e/`, gitignored).
 * Idempotente: grava de novo com os mesmos bytes (mesmo sha256 no manifesto).
 */
export async function buildE2eSnapshot(dataDir = '.data-e2e'): Promise<E2eSnapshotResult> {
  const draws = loadFixtureDraws(FIXTURES_DIR);
  if (draws.length === 0) {
    throw new Error('buildE2eSnapshot: nenhuma fixture real encontrada em tests/fixtures/megasena');
  }
  const last = draws[draws.length - 1];
  const first = draws[0];
  await withLock(dataDir, 'megasena', 'build-e2e-snapshot', async () => {
    writeSnapshot(dataDir, 'megasena', draws, {
      lastFetchedAt: last?.source.fetchedAt ?? '',
      checkedAt: last?.source.fetchedAt ?? '',
      partialContests: [],
      unverifiedContests: [],
      command: 'build-e2e-snapshot',
      generator: '1', // snapshot REAL da CLI: sem lacunas (3080–3084 contíguo)
    });
    // docs/17 §3.3: status fixture com a proveniência REAL da fixture 3084.
    if (last && last.contest === 3084) {
      escreverStatusE2e(dataDir, 'megasena', last.contest, last.source.fetchedAt);
    }
  });

  const quina = loadSingleDraw(FIXTURES_QUINA_DIR, E2E_QUINA_CONTEST, adaptCaixaQuina);
  await withLock(dataDir, 'quina', 'build-e2e-snapshot', async () => {
    writeSnapshot(dataDir, 'quina', [quina], {
      lastFetchedAt: quina.source.fetchedAt,
      checkedAt: quina.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'build-e2e-snapshot',
      generator: '1', // 1 concurso real: contíguo por definição
    });
    // Variação BAIXA-3: a Quina leva o status de FONTE FALHANDO (classe de
    // erro; carimbo = último sucesso real) — selo "Fonte indisponível" +
    // StaleBanner em modo `contexto` no E2E.
    escreverStatusE2e(dataDir, 'quina', quina.contest, quina.source.fetchedAt, 'fonte-falhando');
  });

  // PR Lotofácil (D34 / docs/15 §8.3): 1 concurso REAL contíguo (3826), mesmo
  // critério da Quina (docs/12 §6: snapshot de 1 concurso vale para o E2E).
  const lotofacil = loadSingleDraw(
    FIXTURES_LOTOFACIL_DIR,
    E2E_LOTOFACIL_CONTEST,
    adaptCaixaLotofacil,
  );
  await withLock(dataDir, 'lotofacil', 'build-e2e-snapshot', async () => {
    writeSnapshot(dataDir, 'lotofacil', [lotofacil], {
      lastFetchedAt: lotofacil.source.fetchedAt,
      checkedAt: lotofacil.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'build-e2e-snapshot',
      generator: '1', // 1 concurso real: contíguo por definição
    });
    escreverStatusE2e(dataDir, 'lotofacil', lotofacil.contest, lotofacil.source.fetchedAt);
  });

  // PR Lotomania (D34 / docs/15 §6.1): 1 concurso REAL contíguo (2997), mesmo
  // critério da Quina e da Lotofácil. Fixture F1 com 7 faixas (20..15 + 0).
  const lotomania = loadSingleDraw(
    FIXTURES_LOTOMANIA_DIR,
    E2E_LOTOMANIA_CONTEST,
    adaptCaixaLotomania,
  );
  await withLock(dataDir, 'lotomania', 'build-e2e-snapshot', async () => {
    writeSnapshot(dataDir, 'lotomania', [lotomania], {
      lastFetchedAt: lotomania.source.fetchedAt,
      checkedAt: lotomania.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'build-e2e-snapshot',
      generator: '1', // 1 concurso real: contíguo por definição
    });
    escreverStatusE2e(dataDir, 'lotomania', lotomania.contest, lotomania.source.fetchedAt);
  });

  return {
    dataDir,
    firstContest: first?.contest ?? 0,
    lastContest: last?.contest ?? 0,
    count: draws.length,
    quinaContest: quina.contest,
    lotofacilContest: lotofacil.contest,
    lotomaniaContest: lotomania.contest,
  };
}

// Execução direta (opcional): npx tsx tests/support/build-e2e-snapshot.ts
if (process.argv[1] !== undefined && process.argv[1].endsWith('build-e2e-snapshot.ts')) {
  buildE2eSnapshot(process.argv[2] ?? '.data-e2e')
    .then((r) => {
      process.stdout.write(`${JSON.stringify({ event: 'e2e_snapshot_built', ...r })}\n`);
    })
    .catch((err: unknown) => {
      process.stderr.write(`${String(err)}\n`);
      process.exitCode = 1;
    });
}
