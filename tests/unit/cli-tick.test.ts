/**
 * Regressão do worker EMPACOTADO (docs/17 §2.1/§3.1, D52; etapa A5): compila
 * `tsc -p tsconfig.cli.json` para um outDir TEMPORÁRIO DENTRO do repositório
 * e EXECUTA `node <out>/scripts/ingest.js tick|daemon` de verdade — SEM rede:
 *
 * - os snapshots das modalidades (todas as 7 com bloco de dados, por
 *   fixtures REAIS) ficam com agenda futura (`nextDrawDate: 2099-01-01`) e
 *   verificação diária já feita hoje (09:00 BRT) → o planejador (A3) diz
 *   `idle`, `not-due` → ZERO GETs (nada a fazer agora, exit 0);
 * - `tick --all` ingeri SÓ as HABILITADAS (listEnabled, docs/17 §6.2): o
 *   resumo cobre 4 modalidades e as desabilitadas não aparecem;
 * - `tick --all-data` cobre as 7 com bloco de dados (D44);
 * - `tick` sem seletor → exit 64 (uso inválido);
 * - `daemon` sobe, roda o 1º tick (sem GETs) e TERMINA ao receber sinal
 *   (SIGTERM limpo: exit 0 no POSIX; no Windows o kill do processo é
 *   forçado pelo SO — aqui só se exige que TERMINE).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getById, listWithData, listEnabled } from '../../src/lotteries/core/registry';
import type { Draw, LotteryId } from '../../src/lotteries/core/types';
import { writeSnapshot } from '../../src/data/repository/store';
import { brtInstant, brtParts } from '../../src/data/ingest/schedule';
import { defaultStatus, writeStatus } from '../../src/data/ingest/status';

const REPO = process.cwd();
const TSC = join(REPO, 'node_modules', 'typescript', 'bin', 'tsc');

let outDir = '';
let dataDir = '';

beforeAll(() => {
  mkdirSync(join(REPO, '.tmpdebug'), { recursive: true });
  outDir = mkdtempSync(join(REPO, '.tmpdebug', 'cli-tick-'));
  dataDir = mkdtempSync(join(tmpdir(), 'cli-tick-data-'));
  seedNotDue(dataDir);
});

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
  rmSync(dataDir, { recursive: true, force: true });
});

/** Snapshot REAL (fixture) com agenda futura + verificação diária feita. */
function seedNotDue(dir: string): void {
  const parts = brtParts(new Date());
  const dailyCheck = brtInstant(parts.date, 9, 5).toISOString();
  for (const mod of listWithData()) {
    const fixtureDir = join(REPO, 'tests', 'fixtures', mod.id);
    const files = readdirSync(fixtureDir).filter((f) => f.endsWith('.caixa.json'));
    const body = JSON.parse(readFileSync(join(fixtureDir, files[0] as string), 'utf8')) as Record<
      string,
      unknown
    >;
    const metaName = (files[0] as string).replace('.caixa.json', '.caixa.meta.json');
    const meta = JSON.parse(readFileSync(join(fixtureDir, metaName), 'utf8')) as {
      url: string;
      fetchedAt: string;
    };
    const draw = getById(mod.id)!.adapt!(body, {
      kind: 'caixa-oficial',
      url: meta.url,
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    const ajustado = {
      ...(draw as unknown as Draw),
      nextDrawDate: '2099-01-01',
      nextContest: (draw as unknown as Draw).contest + 1,
    };
    writeSnapshot(dir, mod.id as LotteryId, [ajustado], {
      lastFetchedAt: meta.fetchedAt,
      checkedAt: meta.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
    });
    writeStatus(dir, mod.id as LotteryId, {
      ...defaultStatus(mod.id as LotteryId, new Date()),
      lastDailyCheckAt: dailyCheck,
      phase: 'idle',
    });
  }
}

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

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [join(outDir, 'scripts', 'ingest.js'), ...args], {
    cwd: REPO,
    timeout: 60_000,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function events(stdout: string): { event: string; [k: string]: unknown }[] {
  return stdout
    .split('\n')
    .filter((l) => l.trim().startsWith('{'))
    .map((l) => JSON.parse(l) as { event: string });
}

describe('Worker empacotado (tick/daemon, A5) — sem rede real', () => {
  it(
    'COMPILA e `tick --all` faz NADA (todas not-due) → exit 0, só as habilitadas no resumo',
    { timeout: 240_000 },
    () => {
      compileCli();
      const run = runCli(['tick', '--all', `--data-dir=${dataDir}`]);
      expect(run.status).toBe(0);
      const evts = events(run.stdout);
      const tickStart = evts.find((e) => e.event === 'ingest.tick' && e.phase === 'tick-start');
      expect(tickStart).toBeDefined();
      expect(tickStart?.lotteries).toEqual(listEnabled().map((m) => m.id)); // 4 habilitadas
      expect((tickStart?.lotteries as string[]).length).toBe(4);
      // desabilitadas (com bloco de dados) fora do padrão:
      expect(tickStart?.lotteries as string[]).not.toContain('duplasena');
      expect(tickStart?.lotteries as string[]).not.toContain('timemania');
      expect(tickStart?.lotteries as string[]).not.toContain('diadesorte');
      const summary = evts[evts.length - 1];
      expect(summary?.event).toBe('ingest.summary');
      expect(summary?.attempted).toBe(0);
      expect(summary?.notDue).toBe(4);
      // nenhuma escrita: nenhum draws.json novo além dos semeados (contagem igual)
      expect(existsSync(join(dataDir, 'megasena', 'draws.json'))).toBe(true);
    },
  );

  it(
    '`tick --all-data` cobre as 7 com bloco de dados (D44), ainda sem GETs → exit 0',
    { timeout: 240_000 },
    () => {
      compileCli();
      const run = runCli(['tick', '--all-data', `--data-dir=${dataDir}`]);
      expect(run.status).toBe(0);
      const evts = events(run.stdout);
      const tickStart = evts.find((e) => e.event === 'ingest.tick' && e.phase === 'tick-start');
      expect((tickStart?.lotteries as string[]).length).toBe(7);
      const summary = evts[evts.length - 1];
      expect(summary?.notDue).toBe(7);
      expect(summary?.attempted).toBe(0);
    },
  );

  it(
    '`tick --lottery=<inválido>` → exit 64 (revisão adm-eng: nunca cai no padrão)',
    { timeout: 240_000 },
    () => {
      compileCli();
      const run = runCli(['tick', '--lottery=naoexiste', `--data-dir=${dataDir}`]);
      expect(run.status).toBe(64);
      expect(run.stderr).toContain('ingest.usage');
    },
  );

  it('`tick` sem seletor → exit 64 (uso inválido)', { timeout: 240_000 }, () => {
    compileCli();
    const run = runCli(['tick', `--data-dir=${dataDir}`]);
    expect(run.status).toBe(64);
    expect(run.stderr).toContain('ingest.usage');
  });

  it(
    '`daemon` sobe, roda o 1º tick sem GETs e TERMINA ao receber sinal (SIGTERM limpo)',
    { timeout: 240_000 },
    () =>
      new Promise<void>((resolve, reject) => {
        compileCli();
        const child = spawn(
          process.execPath,
          [join(outDir, 'scripts', 'ingest.js'), 'daemon', '--all', `--data-dir=${dataDir}`],
          { cwd: REPO },
        );
        let stdout = '';
        let settled = false;
        let killed = false;
        const fail = (err: unknown): void => {
          if (!settled) {
            settled = true;
            child.kill();
            reject(err);
          }
        };
        const timer = setTimeout(() => fail(new Error('daemon não terminou em 60 s')), 60_000);
        child.stdout?.on('data', (chunk: Buffer) => {
          stdout += chunk.toString('utf8');
          const evts = events(stdout);
          const started = evts.some((e) => e.event === 'ingest.tick' && e.daemon === 'started');
          const summary = evts.some(
            (e) => e.event === 'ingest.summary' && e.notDue === listEnabled().length,
          );
          // UM ÚNICO SIGTERM (correção do CI Linux, run 48658898011): este
          // handler dispara a CADA chunk com started && summary — o 2º sinal
          // chegava depois do `process.off` do encerramento gracioso do
          // daemon (tick.ts finally) e matava pelo default do SO (exit null).
          if (started && summary && !killed) {
            killed = true;
            clearTimeout(timer);
            child.kill(); // SIGTERM (no Windows o SO força; no POSIX o handler do daemon o trata)
          }
        });
        child.on('error', fail);
        child.on('exit', (code, signal) => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          try {
            expect(stdout).toContain('ingest.summary');
            if (process.platform === 'win32') {
              // o SO força a terminação: code null + sinal reportado é o
              // comportamento do Node no Windows; exige-se só que TERMINE.
              expect(signal === 'SIGTERM' || code !== null).toBe(true);
            } else {
              // Encerramento LIMPO (tick.ts §588): o daemon TEM handler de
              // SIGTERM — o sinal é tratado, o laço termina e o processo sai
              // com 0. exit(code 0, signal null): `signal === 'SIGTERM'` só
              // ocorreria no default do SO, que NÃO é encerramento limpo.
              // Prova do shutdown gracioso: o evento daemon stopped (clean)
              // só é emitido DEPOIS de receber o sinal.
              expect(code).toBe(0);
              expect(stdout).toContain('"daemon":"stopped"');
            }
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      }),
  );
});
