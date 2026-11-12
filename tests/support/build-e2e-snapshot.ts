/**
 * Helper de teste (B1, docs/09 §8): gera um snapshot REAL em `.data-e2e/`
 * a partir das fixtures REAIS de `tests/fixtures/megasena` (3080–3084),
 * usando o MESMO store de produção do L5 (lock O_EXCL, escrita atômica
 * tmp+fsync+rename, manifesto sha256, `generator.cli '1'`, sem lacunas).
 *
 * NÃO importa nada fora de `src/data` e `src/lotteries`. NUNCA use este
 * helper em produção — o volume de produção é o `$DATA_DIR` real.
 *
 * Uso (op-front, E2E):
 *   import { buildE2eSnapshot } from '../../support/build-e2e-snapshot';
 *   const snapshot = await buildE2eSnapshot('.data-e2e'); // dataDir do E2E
 *   // e rode o Next/Playwright com DATA_DIR='.data-e2e'.
 *
 * Estados do E2E (determinismo, D28):
 *   - getByNumber(3080..3084): SEMPRE `ok` (concurso passado não fica stale).
 *   - getByNumber fora da faixa: `not-found` (determinístico).
 *   - getLatest/listRange(1): dado REAL datado — o estado pode ser `ok` OU
 *     `stale` conforme a data corrente (o `nextDrawDate` do 3084 é
 *     2026-11-12 e o `nextContest` 3085 não existe no snapshot). O teste
 *     deve ACEITAR OS DOIS estados e, em `stale`, validar o aviso datado.
 *     NUNCA asserte números que não estejam nos fixtures.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { adaptCaixaMegaSena } from '../../src/lotteries/megasena/adapter';
import type { Draw } from '../../src/lotteries/core/types';
import { writeSnapshot, withLock } from '../../src/data/repository/store';

const FIXTURES_DIR = join('tests', 'fixtures', 'megasena');
/** Faixa contínua 3080–3084 (fixtures reais capturadas em 2026-11-12). */
export const E2E_CONTEST_RANGE = { first: 3080, last: 3084 } as const;

export interface E2eSnapshotResult {
  dataDir: string;
  firstContest: number;
  lastContest: number;
  count: number;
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

/**
 * Gera o snapshot do E2E em `dataDir` (default `.data-e2e/`, gitignored).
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
  });
  return {
    dataDir,
    firstContest: first?.contest ?? 0,
    lastContest: last?.contest ?? 0,
    count: draws.length,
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
