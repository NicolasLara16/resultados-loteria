/**
 * Regressão do ENTRYPOINT da CLI empacotada (docs/09 §4, D26): compila
 * `tsc -p tsconfig.cli.json` para um outDir TEMPORÁRIO DENTRO do repositório
 * (o CJS emitido precisa resolver o `node_modules` ao subir a árvore) e
 * EXECUTA `node <out>/scripts/ingest.js` de verdade.
 *
 * Motivo: o entrypoint usava top-level await, que o CommonJS emitido rejeita
 * (TS1309) — a CLI não compilava e, via tsx, nem carregava
 * (ERR_REQUIRE_ASYNC_MODULE). Este teste garante que isso nunca regrida:
 * sem compilar e rodar o binário, não há portal atualizado.
 *
 * Determinístico e SEM rede: `verify` lê um snapshot real construído a partir
 * da fixture `tests/fixtures/megasena/3084.caixa.json` (fail-closed) em um
 * data-dir temporário FORA do repositório. Sem `npm run build` (Next) e sem
 * Playwright; os diretórios temporários são limpos no fim da suíte.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adaptCaixaMegaSena } from '../../src/lotteries/megasena/adapter';
import type { Draw } from '../../src/lotteries/core/types';
import { writeSnapshot } from '../../src/data/repository/store';

const REPO = process.cwd();
const TSC = join(REPO, 'node_modules', 'typescript', 'bin', 'tsc');

let outDir = '';
let dataDir = '';

beforeAll(() => {
  // Dentro do repositório (e ignorado pelo git): o CJS emitido precisa
  // encontrar o `node_modules` subindo a árvore de diretórios.
  mkdirSync(join(REPO, '.tmpdebug'), { recursive: true });
  outDir = mkdtempSync(join(REPO, '.tmpdebug', 'cli-packaged-'));
  dataDir = mkdtempSync(join(tmpdir(), 'cli-packaged-data-')); // FORA do repo
});

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
  rmSync(dataDir, { recursive: true, force: true });
});

function compileCli(): void {
  const result = spawnSync(process.execPath, [TSC, '-p', 'tsconfig.cli.json', '--outDir', outDir], {
    cwd: REPO,
    timeout: 180_000,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(
      `tsc -p tsconfig.cli.json falhou (status ${String(result.status)}): ${(
        result.stderr ?? ''
      ).slice(0, 500)}`,
    );
  }
}

/** Snapshot REAL (fixture 3084) no data-dir temporário, como em produção. */
function seedSnapshot(): void {
  const dir = join(REPO, 'tests', 'fixtures', 'megasena');
  const body = readFileSync(join(dir, '3084.caixa.json'), 'utf8');
  const meta = JSON.parse(readFileSync(join(dir, '3084.caixa.meta.json'), 'utf8')) as {
    url: string;
    fetchedAt: string;
    sha256: string;
  };
  const draw = adaptCaixaMegaSena(JSON.parse(body) as unknown, {
    kind: 'caixa-oficial',
    url: meta.url,
    fetchedAt: meta.fetchedAt,
    verifiedOfficial: true,
    sha256: meta.sha256,
  });
  writeSnapshot(dataDir, 'megasena', [draw as Draw], {
    lastFetchedAt: meta.fetchedAt,
    checkedAt: meta.fetchedAt,
    partialContests: [],
    unverifiedContests: [],
    command: 'ingest',
  });
}

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [join(outDir, 'scripts', 'ingest.js'), ...args], {
    cwd: REPO,
    timeout: 60_000,
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

describe('CLI empacotada (tsc -p tsconfig.cli.json → CJS) — regressão do entrypoint', () => {
  it(
    'COMPILE sem erros e emite o binário CJS (TS1309 do top-level await não volta)',
    { timeout: 240_000 },
    () => {
      compileCli();
      expect(() => readFileSync(join(outDir, 'scripts', 'ingest.js'), 'utf8')).not.toThrow();
    },
  );

  it(
    'EXECUTA `verify` sobre snapshot real da fixture 3084 → exit 0 + verify.ok',
    { timeout: 240_000 },
    () => {
      compileCli(); // idempotente e barato (~4 s); garante a ordem independente do teste anterior
      seedSnapshot();
      const run = runCli(['verify', '--lottery=megasena', `--data-dir=${dataDir}`]);
      expect(run.status).toBe(0);
      const events = run.stdout
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((l) => JSON.parse(l) as { event: string });
      expect(events.some((e) => e.event === 'verify.ok')).toBe(true);
      expect(events[events.length - 1]?.event).toBe('ingest.summary');
    },
  );

  it(
    'EXECUTA uso inválido → exit 64 (contrato docs/09 §4.5 preservado no CJS)',
    { timeout: 240_000 },
    () => {
      compileCli();
      const run = runCli(['comando-inexistente', '--lottery=megasena', `--data-dir=${dataDir}`]);
      expect(run.status).toBe(64);
      expect(run.stderr).toContain('ingest.usage');
    },
  );
});
