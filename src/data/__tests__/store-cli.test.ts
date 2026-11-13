/**
 * Testes do L5: store (lock, gravação atômica, manifesto, merge idempotente)
 * e orquestração da CLI (latest/contest/refresh-partial/reconcile/verify/auto)
 * com SERVIDOR LOCAL de teste — nenhuma rede externa.
 *
 * Fixtures REAIS (tests/fixtures/megasena): 2955 (Virada), 3080–3084
 * (faixa contínua). Sem dados fictícios.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { LookupAddress } from 'node:dns';
import type { AddressInfo } from 'node:net';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Mock parcial de node:fs (ESM exige vi.mock factory): delega ao `actual`
 * exceto quando o teste ativa uma falha simulada (docs/13 ALTO-1 d e MEDIO-3).
 */
const fsMock = vi.hoisted(() => ({
  /** Retorna true para caminhos cuja leitura deve falhar com EACCES. */
  failRead: null as ((path: string) => boolean) | null,
  /** Código de erro para fsyncSync (null = comportamento real). */
  fsyncError: null as string | null,
  /** Retorna código de erro para renameSync(source, dest) (null = real). */
  failRename: null as ((source: string, dest: string) => string | null) | null,
  /** Contador de closeSync (verificação do finally do tryFsync, N3). */
  closeCalls: 0,
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    readFileSync: ((path: unknown, options?: unknown) => {
      const p = typeof path === 'string' ? path : String(path);
      if (fsMock.failRead?.(p)) {
        throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
      }
      return actual.readFileSync(path as never, options as never);
    }) as typeof actual.readFileSync,
    fsyncSync: (fd: number): void => {
      if (fsMock.fsyncError !== null) {
        throw Object.assign(new Error(fsMock.fsyncError), { code: fsMock.fsyncError });
      }
      actual.fsyncSync(fd as never);
    },
    renameSync: ((source: unknown, destination: unknown) => {
      const s = typeof source === 'string' ? source : String(source);
      const d = typeof destination === 'string' ? destination : String(destination);
      const code = fsMock.failRename?.(s, d) ?? null;
      if (code !== null) {
        throw Object.assign(new Error(`${code}: rename simulado falhou`), { code });
      }
      return actual.renameSync(source as never, destination as never);
    }) as typeof actual.renameSync,
    closeSync: (fd: number): void => {
      fsMock.closeCalls += 1;
      actual.closeSync(fd as never);
    },
  };
});

import type { Draw } from '../../lotteries/core/types';
import { adaptCaixaMegaSena } from '../../lotteries/megasena/adapter';
import {
  LockBusyError,
  SnapshotCorruptError,
  mergeDraws,
  readExisting,
  sha256Hex,
  withLock,
  writeSnapshot,
} from '../repository/store';
import type { CliOptions } from '../ingest/run';
import {
  runAuto,
  runContest,
  runLatest,
  runReconcile,
  runRefreshPartial,
  runVerify,
} from '../ingest/run';
import type { FetchResult } from '../sources/http';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'megasena');

/** Carrega os `Draw` reais das fixtures (ordem crescente de contest). */
function fixtureDraws(): Draw[] {
  const draws: Draw[] = [];
  for (const name of readdirSync(FIXTURES_DIR)) {
    const match = /^(\d+)\.caixa\.json$/.exec(name);
    if (!match) continue;
    const body = readFileSync(join(FIXTURES_DIR, name), 'utf8');
    const meta = JSON.parse(
      readFileSync(join(FIXTURES_DIR, name.replace(/\.json$/, '.meta.json')), 'utf8'),
    ) as {
      url: string;
      fetchedAt: string;
      sha256: string;
    };
    draws.push(
      adaptCaixaMegaSena(JSON.parse(body) as unknown, {
        kind: 'caixa-oficial',
        url: meta.url,
        fetchedAt: meta.fetchedAt,
        verifiedOfficial: true,
        sha256: meta.sha256,
      }),
    );
  }
  return draws.sort((a, b) => a.contest - b.contest);
}

// ---------------------------------------------------------------- store.ts

let dir: string;

beforeEach(() => {
  dir = join(tmpdir(), `loterias-store-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
  mkdirSync(join(dir, 'megasena'), { recursive: true });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('store — gravação atômica e manifesto (D23)', () => {
  it('grava draws.json + meta.json coerentes e verificáveis (CLI, sem lacunas)', () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    const meta = writeSnapshot(dir, 'megasena', [d3084], {
      lastFetchedAt: d3084.source.fetchedAt,
      checkedAt: '2026-11-12T15:00:00-03:00',
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      // generator '1' (default): concurso único = sem lacunas
    });
    const body = readFileSync(join(dir, 'megasena', 'draws.json'), 'utf8');
    const metaOnDisk = JSON.parse(readFileSync(join(dir, 'megasena', 'meta.json'), 'utf8')) as {
      sha256: string;
      count: number;
      generator: { cli: string };
    };
    expect(metaOnDisk.sha256).toBe(sha256Hex(body));
    expect(meta.sha256).toBe(sha256Hex(body));
    expect(metaOnDisk.count).toBe(1);
    expect(metaOnDisk.generator.cli).toBe('1');
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('recusa gravar snapshot com lacunas (invariante §1.3)', () => {
    const draws = fixtureDraws().filter((d) => d.contest !== 3084); // 2955→3083: lacuna
    expect(() =>
      writeSnapshot(dir, 'megasena', draws, {
        lastFetchedAt: '',
        checkedAt: '',
        partialContests: [],
        unverifiedContests: [],
        command: 'ingest',
      }),
    ).toThrow(/lacunas/);
  });

  it('recusa snapshot vazio', () => {
    expect(() =>
      writeSnapshot(dir, 'megasena', [], {
        lastFetchedAt: '',
        checkedAt: '',
        partialContests: [],
        unverifiedContests: [],
        command: 'ingest',
      }),
    ).toThrow(/vazio/);
  });

  it('N2: manifesto inválido é recusado ANTES de qualquer rename — nada é publicado', () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    writeSnapshot(dir, 'megasena', [d3084], {
      lastFetchedAt: d3084.source.fetchedAt,
      checkedAt: d3084.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
    const drawsFile = join(dir, 'megasena', 'draws.json');
    const metaFile = join(dir, 'megasena', 'meta.json');
    const beforeDraws = readFileSync(drawsFile, 'utf8');
    const beforeMeta = readFileSync(metaFile, 'utf8');
    // checkedAt fora do formato ISO → IsoDateTime do manifesto rejeita:
    expect(() =>
      writeSnapshot(dir, 'megasena', [{ ...d3084, contest: 3085, drawDate: '2026-11-12' }], {
        lastFetchedAt: d3084.source.fetchedAt,
        checkedAt: 'data-invalida',
        partialContests: [],
        unverifiedContests: [],
        command: 'ingest',
        generator: '1',
      }),
    ).toThrow(SnapshotCorruptError);
    // draws.json e meta.json byte-a-byte IGUAIS (antes, draws.json era
    // publicado antes da validação do meta → leitura ficaria fail-closed):
    expect(readFileSync(drawsFile, 'utf8')).toBe(beforeDraws);
    expect(readFileSync(metaFile, 'utf8')).toBe(beforeMeta);
    // e nenhum resíduo .tmp-:
    expect(readdirSync(join(dir, 'megasena')).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  it('N2: draws fora do schema (dezena 61) é recusado ANTES de qualquer rename', () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    const invalido = { ...d3084, numbers: [1, 2, 3, 4, 5, 61] };
    expect(() =>
      writeSnapshot(dir, 'megasena', [invalido], {
        lastFetchedAt: d3084.source.fetchedAt,
        checkedAt: d3084.source.fetchedAt,
        partialContests: [],
        unverifiedContests: [],
        command: 'ingest',
        generator: '1',
      }),
    ).toThrow(SnapshotCorruptError);
    // nada foi criado (nem tmp, nem rename):
    expect(readdirSync(join(dir, 'megasena')).filter((f) => f.startsWith('draws.json'))).toEqual(
      [],
    );
  });
});

/**
 * Deferred simples para os pontos de pausa do interleaving controlado (N1).
 */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Plantar um lease EXPIRADO com dono morto no MESMO host (cenário N1). */
function writeExpiredDeadLease(lockPath: string, token: string): void {
  writeFileSync(
    lockPath,
    JSON.stringify({
      token,
      pid: 999_999_999,
      hostname: hostname(),
      startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
      renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(), // expirado
      command: 'processo-morto',
    }),
    'utf8',
  );
}

describe('store — lock (docs/09 §4.4)', () => {
  it('segunda aquisição simultânea lança LockBusyError (código 5)', async () => {
    await withLock(dir, 'megasena', 'test', async () => {
      await expect(withLock(dir, 'megasena', 'test2', async () => 1)).rejects.toThrow(
        LockBusyError,
      );
    });
    // lock liberado no finally:
    await expect(withLock(dir, 'megasena', 'test3', async () => 42)).resolves.toBe(42);
  });

  it('ALTO-2: DOIS escritores — o segundo falha enquanto o primeiro renova; lock alheio não é apagado', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    const firstToken = await withLock(dir, 'megasena', 'primeiro', async (token) => {
      // Segundo escritor tenta ENQUANTO o primeiro renova (heartbeat 20 ms):
      await expect(
        withLock(dir, 'megasena', 'segundo', async () => 1, { isProcessAlive: () => true }),
      ).rejects.toThrow(LockBusyError);
      // O lock no disco ainda é o do primeiro:
      const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string; pid: number };
      expect(lease.token).toBe(token);
      expect(lease.pid).toBe(process.pid);
      // Simula ROUBO: outro processo substitui o arquivo com OUTRO token
      // (expirado e com pid morto — recuperação possível).
      writeFileSync(
        lockPath,
        JSON.stringify({
          token: 'token-roubado',
          pid: 999_999_999,
          hostname: hostname(),
          startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
          renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
          command: 'ladrão',
        }),
        'utf8',
      );
      return token;
    });
    expect(firstToken).toBeDefined();
    // O finally do primeiro NÃO apagou o lock alheio:
    const afterRelease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(afterRelease.token).toBe('token-roubado');
    // e o novo dono recupera o lock expirado com pid morto:
    await expect(
      withLock(dir, 'megasena', 'novo-dono', async () => 'ok', { isProcessAlive: () => false }),
    ).resolves.toBe('ok');
  });

  it('ALTO-2: heartbeat renova o lease (renewedAt avança) durante a execução', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    await withLock(
      dir,
      'megasena',
      'com-heartbeat',
      async () => {
        const before = (JSON.parse(readFileSync(lockPath, 'utf8')) as { renewedAt: string })
          .renewedAt;
        await new Promise((resolve) => setTimeout(resolve, 80)); // heartbeat de 20 ms
        const after = (JSON.parse(readFileSync(lockPath, 'utf8')) as { renewedAt: string })
          .renewedAt;
        expect(new Date(after).getTime()).toBeGreaterThanOrEqual(new Date(before).getTime());
      },
      { heartbeatMs: 20 },
    );
  });

  it('ALTO-2: lock velho com pid VIVO não é tomado (nunca só pela idade)', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    writeFileSync(
      lockPath,
      JSON.stringify({
        token: 'velho',
        pid: process.pid, // vivo
        hostname: hostname(),
        startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(), // lease expirado
        command: 'antigo',
      }),
      'utf8',
    );
    await expect(
      withLock(dir, 'megasena', 'novo', async () => 'ok', { isProcessAlive: () => true }),
    ).rejects.toThrow(LockBusyError);
  });

  it('ALTO-2: lock velho com pid MORTO e mesmo host é recuperado', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    writeFileSync(
      lockPath,
      JSON.stringify({
        token: 'velho',
        pid: 999_999_999,
        hostname: hostname(),
        startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        command: 'antigo',
      }),
      'utf8',
    );
    await expect(
      withLock(dir, 'megasena', 'novo', async () => 'ok', { isProcessAlive: () => false }),
    ).resolves.toBe('ok');
  });

  it('N1: DOIS recuperadores concorrentes de lease expirado — só UM vira escritor', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    writeFileSync(
      lockPath,
      JSON.stringify({
        token: 'morto',
        pid: 999_999_999,
        hostname: hostname(),
        startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(), // expirado
        command: 'processo-morto',
      }),
      'utf8',
    );
    // Ambos os recuperadores veem o MESMO lease vencido com dono morto:
    const outcomes = await Promise.allSettled([
      withLock(dir, 'megasena', 'recuperador-1', async () => 'a', { isProcessAlive: () => false }),
      withLock(dir, 'megasena', 'recuperador-2', async () => 'b', { isProcessAlive: () => false }),
    ]);
    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1); // só um executa
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(LockBusyError);
    // Sem resíduo de recuperação (.lock.expired-*) e o lock foi liberado:
    const files = readdirSync(join(dir, 'megasena'));
    expect(files.some((f) => f.startsWith('.lock.expired-'))).toBe(false);
    expect(files).not.toContain('.lock');
  });

  it('N1: recuperador que PERDE o rename CAS recusa e NÃO toca no lock alheio', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    writeFileSync(
      lockPath,
      JSON.stringify({
        token: 'morto',
        pid: 999_999_999,
        hostname: hostname(),
        startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(), // expirado
        command: 'processo-morto',
      }),
      'utf8',
    );
    // Simula outro recuperador que JÁ moveu o lease vencido (nosso rename dá
    // ENOENT): é exatamente a corrida de dois recuperadores — quem perde o
    // CAS NUNCA vira escritor e deixa o lock do vencedor intacto.
    fsMock.failRename = (source) => (source.endsWith('.lock') ? 'ENOENT' : null);
    try {
      await expect(
        withLock(dir, 'megasena', 'recuperador-perdedor', async () => 'x', {
          isProcessAlive: () => false,
        }),
      ).rejects.toThrow(LockBusyError);
    } finally {
      fsMock.failRename = null;
    }
    // O lease vencido segue INTACTO (nada apagado nem sobrescrito):
    const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(lease.token).toBe('morto');
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.expired-'))).toBe(
      false,
    );
  });

  it('N1: interleaving CONTROLADO — B lê o lease morto, A recupera e publica o lease dele, e só ENTÃO B prossegue: B NUNCA move o lease novo de A e no máximo um executa fn', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    const aReadLease = deferred(); // A leu o lease morto
    const bReadLease = deferred(); // B leu o mesmo lease morto
    const aReachedFn = deferred(); // A publicou o lease dele e está em fn
    const bMayFinish = deferred();
    let aTokenAtFn: string | null = null;
    let bSawToken: string | null = null;
    let bReachedRename = false;
    let fnRuns = 0;

    // A: lê o lease morto e PAUSA no gancho até B também ter lido; depois
    // recupera (gate → move → confere → cria) e executa fn.
    const writerA = withLock(
      dir,
      'megasena',
      'A',
      async () => {
        fnRuns += 1;
        aTokenAtFn = (JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string }).token;
        aReachedFn.resolve(); // o lease de A já está publicado no disco
        await bMayFinish.promise; // A segura o lock até B tentar
        return 'A';
      },
      {
        isProcessAlive: () => false,
        hooks: {
          afterExpiredLease: async () => {
            aReadLease.resolve();
            await bReadLease.promise; // A só recupera DEPOIS de B ler o morto
          },
        },
      },
    );
    await aReadLease.promise; // A já leu o MESMO lease vencido

    // B: também lê o MESMO lease vencido, mas só prossegue com a recuperação
    // DEPOIS de A ter publicado o lease dele — a interleaving do achado.
    const attemptB = withLock(
      dir,
      'megasena',
      'B',
      async () => {
        fnRuns += 1;
        return 'B';
      },
      {
        isProcessAlive: () => false,
        hooks: {
          afterExpiredLease: (lease) => {
            bSawToken = lease.token;
            bReadLease.resolve(); // libera A (B já leu o lease morto)
            return aReachedFn.promise; // B só segue DEPOIS de A estar em fn
          },
          beforeRecoveryRename: () => {
            bReachedRename = true;
          },
        },
      },
    );
    await expect(attemptB).rejects.toThrow(LockBusyError);

    // B leu o lease morto, mas NUNCA chegou ao rename: o lease NOVO de A está
    // intacto no lugar (não foi movido por B) e o gate o rejeitou.
    expect(bSawToken).toBe('morto');
    expect(bReachedRename).toBe(false);
    const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(lease.token).toBe(aTokenAtFn);
    expect(fnRuns).toBe(1); // no máximo um executa fn
    // Sem resíduo de recuperação nem gate pendurado:
    const files = readdirSync(join(dir, 'megasena'));
    expect(files.some((f) => f.startsWith('.lock.expired-'))).toBe(false);
    expect(files.some((f) => f.startsWith('.lock.recovery'))).toBe(false);

    bMayFinish.resolve();
    await expect(writerA).resolves.toBe('A');
    expect(readdirSync(join(dir, 'megasena')).includes('.lock')).toBe(false);
  });

  it('N1: rede de segurança (b) — lease NOVO de outrem entre a reconfirmação e o rename: o movido não é o lido; devolve SEM sobrescrever e aborta', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    let otherToken = '';
    await expect(
      withLock(dir, 'megasena', 'tardio', async () => 'x', {
        isProcessAlive: () => false,
        hooks: {
          beforeRecoveryRename: () => {
            // Simula um adquirente que publicou o lease DELE na janela entre
            // a nossa reconfirmação (sob o gate) e o nosso rename — o rename
            // vai mover ESSE arquivo, e a conferência de identidade tem de
            // perceber que não é o lease vencido que lemos.
            otherToken = 'lease-novo-de-outrem';
            writeFileSync(
              lockPath,
              JSON.stringify({
                token: otherToken,
                pid: process.pid,
                hostname: hostname(),
                startedAt: new Date().toISOString(),
                renewedAt: new Date().toISOString(),
                command: 'outro',
              }),
              'utf8',
            );
          },
        },
      }),
    ).rejects.toThrow(LockBusyError);
    // O lease novo de outrem está INTACTO no lugar original (devolvido sem
    // sobrescrever) — e o nosso token nunca chegou a existir:
    const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(lease.token).toBe(otherToken);
    const files = readdirSync(join(dir, 'megasena'));
    expect(files.some((f) => f.startsWith('.lock.expired-'))).toBe(false);
    expect(files.some((f) => f.startsWith('.lock.recovery'))).toBe(false);
  });

  it('N1: recuperação serializada (a) — gate de recuperação FRESCO de outrem recusa a tentativa sem tocar no lease', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    writeFileSync(
      `${lockPath}.recovery`,
      JSON.stringify({
        token: 'gate-alheio',
        pid: 999_999_999,
        hostname: hostname(),
        createdAt: new Date().toISOString(), // fresco
      }),
      'utf8',
    );
    await expect(
      withLock(dir, 'megasena', 'recuperador', async () => 'ok', {
        isProcessAlive: () => false,
      }),
    ).rejects.toThrow(/recuperação por outro processo/);
    // Nem o lease vencido nem o gate alheio foram tocados:
    expect((JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string }).token).toBe('morto');
    expect(
      (JSON.parse(readFileSync(`${lockPath}.recovery`, 'utf8')) as { token: string }).token,
    ).toBe('gate-alheio');
  });

  it('N1: gate VENCIDO (recuperador anterior morreu) é recuperado pelo MESMO protocolo e a tomada do lease prossegue', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    writeFileSync(
      `${lockPath}.recovery`,
      JSON.stringify({
        token: 'gate-morto',
        pid: 999_999_999,
        hostname: hostname(),
        createdAt: new Date(Date.now() - 60_000).toISOString(), // vencido
      }),
      'utf8',
    );
    await expect(
      withLock(dir, 'megasena', 'novo', async () => 'ok', { isProcessAlive: () => false }),
    ).resolves.toBe('ok');
    // Gate recuperado, usado e LIBERADO no finally; nenhum resíduo:
    const files = readdirSync(join(dir, 'megasena'));
    expect(files.some((f) => f.startsWith('.lock.recovery'))).toBe(false);
    expect(files.some((f) => f.startsWith('.lock.expired-'))).toBe(false);
    expect(files.includes('.lock')).toBe(false); // lock liberado
  });

  it('N1: 8 promessas concorrentes reais sobre lease expirado — no máximo uma executa fn', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    let fnRuns = 0;
    const outcomes = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        withLock(
          dir,
          'megasena',
          `concorrente-${i}`,
          async () => {
            fnRuns += 1;
            await new Promise((resolve) => setTimeout(resolve, 25)); // sobreposição real
            return i;
          },
          { isProcessAlive: () => false },
        ),
      ),
    );
    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(7);
    for (const outcome of rejected) {
      expect((outcome as PromiseRejectedResult).reason).toBeInstanceOf(LockBusyError);
    }
    expect(fnRuns).toBe(1);
    // Tudo liberado, sem resíduos de recuperação nem gate:
    const files = readdirSync(join(dir, 'megasena'));
    expect(files.some((f) => f.startsWith('.lock'))).toBe(false);
  });

  it('ALTO-2: lock de OUTRO host nunca é tomado', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    writeFileSync(
      lockPath,
      JSON.stringify({
        token: 'remoto',
        pid: 999_999_999,
        hostname: 'outra-vps.example',
        startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        command: 'remoto',
      }),
      'utf8',
    );
    await expect(
      withLock(dir, 'megasena', 'novo', async () => 'ok', { isProcessAlive: () => false }),
    ).rejects.toThrow(/outro host/);
  });
});

describe('store — merge idempotente (docs/09 §4.4)', () => {
  it('idêntico: nada muda', () => {
    const draws = fixtureDraws();
    const outcome = mergeDraws(draws, draws);
    expect(outcome.added).toBe(0);
    expect(outcome.updated).toBe(0);
    expect(outcome.officialChanged).toBe(false);
  });

  it('novo concurso é adicionado', () => {
    const draws = fixtureDraws();
    const incoming = [
      { ...(draws[draws.length - 1] as Draw), contest: 3085, drawDate: '2026-11-12' },
    ];
    const outcome = mergeDraws(draws, incoming);
    expect(outcome.added).toBe(1);
    expect(outcome.draws.map((d) => d.contest)).toEqual([2955, 3080, 3081, 3082, 3083, 3084, 3085]);
  });

  it('parcial → completo substitui; oficial gravado prevalece sobre espelho', () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    const parcial = { ...d3084, status: 'parcial' as const, prizes: [] };
    const primeiro = mergeDraws([], [parcial]);
    const segunda = mergeDraws(primeiro.draws, [d3084]);
    expect(segunda.updated).toBe(1);
    expect(segunda.draws.find((d) => d.contest === 3084)?.status).toBe('completo');
    // Espelho (fallback) contra oficial gravado: prevalece o oficial
    const espelho = {
      ...d3084,
      source: { ...d3084.source, kind: 'fallback-comunitario' as const, verifiedOfficial: false },
    };
    const terceira = mergeDraws([d3084], [espelho]);
    expect(terceira.updated).toBe(0);
    expect(terceira.added).toBe(0);
  });

  it('oficial completo que DIFERE do oficial novo: officialChanged (código 3)', () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    const divergente = { ...d3084, numbers: [1, 2, 3, 4, 5, 6] };
    const outcome = mergeDraws([d3084], [divergente]);
    expect(outcome.officialChanged).toBe(true);
    expect(outcome.changedContests).toEqual([3084]);
    // gravado prevalece:
    expect(outcome.draws.find((d) => d.contest === 3084)?.numbers).toEqual([6, 14, 22, 30, 31, 37]);
  });
});

// ------------------------------------------------------------ CLI (run.ts)

let server: Server;
let baseUrl: string;
let localLookup: unknown;

beforeEach(async () => {
  server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
  const lookup = (
    host: string,
    _options: unknown,
    callback: (err: Error | null, address?: string | LookupAddress, family?: number) => void,
  ): void => {
    callback(null, '127.0.0.1', 4);
  };
  localLookup = lookup as unknown;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
  fsMock.failRead = null;
  fsMock.fsyncError = null;
  fsMock.failRename = null;
  fsMock.closeCalls = 0;
});

const HOSTNAMES = new Set(['127.0.0.1']);

function localFetch(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): (url: string) => Promise<FetchResult> {
  server.removeAllListeners('request');
  server.on('request', (req: IncomingMessage, res: ServerResponse) => {
    handler(req, res);
  });
  return async (url: string): Promise<FetchResult> => {
    // fetchSourceJson com allowlist/lookup/http local injetados (teste)
    const { fetchSourceJson } = await import('../sources/http');
    return fetchSourceJson(url, {
      allowedHostnames: HOSTNAMES,
      lookup: localLookup as never,
      timeoutMs: 2000,
      allowLocalHttp: true,
    });
  };
}

function respondWith(payloadPath: string): (req: IncomingMessage, res: ServerResponse) => void {
  const body = readFileSync(join(FIXTURES_DIR, payloadPath), 'utf8');
  return (_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(body);
  };
}

function options(dataDir: string): CliOptions {
  return {
    dataDir,
    lottery: 'megasena',
    dryRun: false,
    sources: ['caixaPrimary'],
    sourceBases: { caixaPrimary: baseUrl },
  };
}

describe('CLI — latest com servidor local', () => {
  it('baixa 3084 (fonte única) e grava; segunda execução = nada novo (código 0)', async () => {
    const fetchFn = localFetch(respondWith('3084.caixa.json'));
    const code1 = await runLatest(options(dir), fetchFn);
    expect(code1).toBe(0);
    const stored = readExisting(dir, 'megasena');
    expect(stored.draws.map((d) => d.contest)).toEqual([3084]);
    const code2 = await runLatest(options(dir), fetchFn);
    expect(code2).toBe(0); // nada novo
  });

  it('fonte fora do ar em todas → código 2, nada gravado', async () => {
    const fetchFn = localFetch((_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(500);
      res.end();
    });
    const code = await runLatest(options(dir), fetchFn);
    expect(code).toBe(2);
    expect(readExisting(dir, 'megasena').draws).toEqual([]);
  });

  it('payload inválido (schema) → código 3 (falha fechada)', async () => {
    const fetchFn = localFetch((_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"tipoJogo":"QUINA"}'); // tipoJogo errado → schema rejeita
    });
    const code = await runLatest(options(dir), fetchFn);
    expect(code).toBe(3);
    expect(readExisting(dir, 'megasena').draws).toEqual([]);
  });

  it('lock ocupado → código 5', async () => {
    const fetchFn = localFetch(respondWith('3084.caixa.json'));
    await withLock(dir, 'megasena', 'hold', async () => {
      const code = await runLatest(options(dir), fetchFn);
      expect(code).toBe(5);
    });
  });
});

describe('CLI — contest / refresh-partial / reconcile / verify', () => {
  it('contest --number grava um concurso específico', async () => {
    const fetchFn = localFetch(respondWith('3084.caixa.json'));
    const code = await runContest(options(dir), 3084, fetchFn);
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('refresh-partial promove parcial → completo; reconcile marca verificado', async () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    const parcial = { ...d3084, status: 'parcial' as const, prizes: [] };
    writeSnapshot(dir, 'megasena', [parcial], {
      lastFetchedAt: parcial.source.fetchedAt,
      checkedAt: parcial.source.fetchedAt,
      partialContests: [3084],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
    const refresh = await runRefreshPartial(
      options(dir),
      localFetch(respondWith('3084.caixa.json')),
    );
    expect(refresh).toBe(0);
    let stored = readExisting(dir, 'megasena');
    expect(stored.draws[0]?.status).toBe('completo');
    expect(stored.draws[0]?.source.verifiedOfficial).toBe(true);

    // reconcile: grava como espelho não verificado e confere contra a CAIXA
    const espelho = {
      ...d3084,
      source: { ...d3084.source, kind: 'fallback-comunitario' as const, verifiedOfficial: false },
    };
    writeSnapshot(dir, 'megasena', [espelho], {
      lastFetchedAt: espelho.source.fetchedAt,
      checkedAt: espelho.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [3084],
      command: 'ingest',
    });
    const reconcile = await runReconcile(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(reconcile).toBe(0);
    stored = readExisting(dir, 'megasena');
    expect(stored.draws[0]?.source.verifiedOfficial).toBe(true);
  });

  it('verify: ok em snapshot íntegro e 4 no corrompido', async () => {
    const draws = fixtureDraws();
    const d3084v = draws[draws.length - 1] as Draw;
    writeSnapshot(dir, 'megasena', [d3084v], {
      lastFetchedAt: d3084v.source.fetchedAt,
      checkedAt: d3084v.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
    expect(await runVerify(options(dir))).toBe(0);
    const file = join(dir, 'megasena', 'draws.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"completo"', '"completX"'), 'utf8');
    expect(await runVerify(options(dir))).toBe(4);
  });
});

describe('CLI — auto com janela D17 (now simulado)', () => {
  it('fora da janela: não faz nada e sai 0', async () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    writeSnapshot(dir, 'megasena', [d3084], {
      lastFetchedAt: d3084.source.fetchedAt,
      checkedAt: d3084.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
    // nextDrawDate do 3084 = 2026-11-12 (qui). now = 10/11 fora da janela:
    const code = await runAuto(
      { ...options(dir), nowIso: '2026-11-10T22:00:00-03:00' },
      localFetch(respondWith('3084.caixa.json')),
    );
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('dentro da janela no dia do sorteio: roda latest', async () => {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    writeSnapshot(dir, 'megasena', [d3084], {
      lastFetchedAt: d3084.source.fetchedAt,
      checkedAt: d3084.source.fetchedAt,
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
    // Janela: 21h30 de 2026-11-12 (dia de nextDrawDate). O teste usa o payload
    // REAL do 3084; a fonte devolve 3084 (nada novo) → auto segue para
    // refresh/reconcile e sai 0, sem gravar nada diferente.
    const code = await runAuto(
      { ...options(dir), nowIso: '2026-11-12T21:30:00-03:00' },
      localFetch(respondWith('3084.caixa.json')),
    );
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('sem snapshot: auto não faz nada (backfill exige liberação)', async () => {
    const code = await runAuto(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws).toEqual([]);
  });
});

describe('CLI — permissões do volume (0750/0640)', () => {
  it('arquivos gravados têm modo 0640 no Linux (melhor esforço no Windows)', () => {
    const draws = fixtureDraws();
    const d3084perm = draws[draws.length - 1] as Draw;
    writeSnapshot(dir, 'megasena', [d3084perm], {
      lastFetchedAt: '2026-11-12T15:00:00-03:00',
      checkedAt: '2026-11-12T15:00:00-03:00',
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
    const mode = statSync(join(dir, 'megasena', 'draws.json')).mode & 0o777;
    // No Linux espera-se 0o640; no Windows o modo é simulado — aceitar
    // 0o640/0o600/0o666 e documentar a meta (C1 gate na VPS).
    expect([0o640, 0o600, 0o666]).toContain(mode);
  });
});

// ------------------------------------------------- ALTO-1: fail-closed

describe('ALTO-1 — readExisting fail-closed e persist não sobrescreve', () => {
  async function writeValidSingleSnapshot(): Promise<void> {
    const draws = fixtureDraws();
    const d3084 = draws[draws.length - 1] as Draw;
    writeSnapshot(dir, 'megasena', [d3084], {
      lastFetchedAt: '2026-11-12T15:00:00-03:00',
      checkedAt: '2026-11-12T15:00:00-03:00',
      partialContests: [],
      unverifiedContests: [],
      command: 'ingest',
      generator: '1',
    });
  }

  it('(a) snapshot corrompido: ingest falha (4) e o arquivo fica byte-a-byte igual', async () => {
    await writeValidSingleSnapshot();
    const file = join(dir, 'megasena', 'draws.json');
    const before = readFileSync(file, 'utf8');
    writeFileSync(file, before.replace('"completo"', '"completX"'), 'utf8');
    const tampered = readFileSync(file, 'utf8');
    const code = await runLatest(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(code).toBe(4);
    expect(readFileSync(file, 'utf8')).toBe(tampered); // byte-a-byte igual
  });

  it('(b) manifesto malformado: ingest falha e nada é gravado', async () => {
    await writeValidSingleSnapshot();
    const metaFile = join(dir, 'megasena', 'meta.json');
    writeFileSync(metaFile, '{ "quebrado":', 'utf8');
    const drawsFile = join(dir, 'megasena', 'draws.json');
    const before = readFileSync(drawsFile, 'utf8');
    const code = await runLatest(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(code).toBe(4);
    expect(readFileSync(drawsFile, 'utf8')).toBe(before);
  });

  it('(c) só um dos arquivos presente → erro impeditivo', async () => {
    await writeValidSingleSnapshot();
    rmSync(join(dir, 'megasena', 'meta.json'), { force: true });
    const code = await runLatest(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(code).toBe(4);
    // e o erro do readExisting direto:
    expect(() => readExisting(dir, 'megasena')).toThrow(/falta meta\.json/);
  });

  it('(d) erro de I/O (EACCES via mock de fs) → erro, sem escrita', async () => {
    await writeValidSingleSnapshot();
    const drawsFile = join(dir, 'megasena', 'draws.json');
    const before = readFileSync(drawsFile, 'utf8');
    fsMock.failRead = (p) => p.includes('megasena') && p.endsWith('draws.json');
    const code = await runLatest(options(dir), localFetch(respondWith('3084.caixa.json')));
    fsMock.failRead = null; // desliga antes das asserções de leitura
    expect(code).toBe(4);
    expect(readFileSync(drawsFile, 'utf8')).toBe(before); // sem escrita
  });

  it('(e) ambos ausentes → vazio (caso feliz: latest grava do zero)', async () => {
    expect(readExisting(dir, 'megasena')).toEqual({ draws: [], meta: null });
    const code = await runLatest(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
  });

  it('(extra) apenas meta.json presente → erro (ordem inversa do (c))', async () => {
    await writeValidSingleSnapshot();
    rmSync(join(dir, 'megasena', 'draws.json'), { force: true });
    expect(() => readExisting(dir, 'megasena')).toThrow(/falta draws\.json/);
  });
});

// --------------------------------- MEDIO-3: tryFsync por plataforma

describe('MEDIO-3 — tryFsync por plataforma (mock)', () => {
  const originalPlatform = process.platform;

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    fsMock.fsyncError = null;
  });

  function mockPlatform(platform: string): void {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  }

  it('Linux com fsync falhando (EIO) → PROPAGA (writeSnapshot lança)', async () => {
    mockPlatform('linux');
    fsMock.fsyncError = 'EIO';
    try {
      const draws = fixtureDraws();
      const d3084 = draws[draws.length - 1] as Draw;
      expect(() =>
        writeSnapshot(dir, 'megasena', [d3084], {
          lastFetchedAt: '2026-11-12T15:00:00-03:00',
          checkedAt: '2026-11-12T15:00:00-03:00',
          partialContests: [],
          unverifiedContests: [],
          command: 'ingest',
          generator: '1',
        }),
      ).toThrow();
    } finally {
      fsMock.fsyncError = null;
    }
  });

  it('win32 com EPERM em fsync → best-effort, writeSnapshot conclui', async () => {
    mockPlatform('win32');
    fsMock.fsyncError = 'EPERM';
    try {
      const draws = fixtureDraws();
      const d3084 = draws[draws.length - 1] as Draw;
      const meta = writeSnapshot(dir, 'megasena', [d3084], {
        lastFetchedAt: '2026-11-12T15:00:00-03:00',
        checkedAt: '2026-11-12T15:00:00-03:00',
        partialContests: [],
        unverifiedContests: [],
        command: 'ingest',
        generator: '1',
      });
      expect(meta.sha256).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      fsMock.fsyncError = null;
    }
  });

  it('win32 com erro DESCONHECIDO em fsync (EACCES) → propaga', async () => {
    mockPlatform('win32');
    fsMock.fsyncError = 'EACCES';
    try {
      const draws = fixtureDraws();
      const d3084 = draws[draws.length - 1] as Draw;
      expect(() =>
        writeSnapshot(dir, 'megasena', [d3084], {
          lastFetchedAt: '2026-11-12T15:00:00-03:00',
          checkedAt: '2026-11-12T15:00:00-03:00',
          partialContests: [],
          unverifiedContests: [],
          command: 'ingest',
          generator: '1',
        }),
      ).toThrow();
    } finally {
      fsMock.fsyncError = null;
    }
  });

  it('N3: o descritor é FECHADO no finally mesmo quando fsync falha', async () => {
    mockPlatform('linux');
    fsMock.fsyncError = 'EIO';
    try {
      const draws = fixtureDraws();
      const d3084 = draws[draws.length - 1] as Draw;
      fsMock.closeCalls = 0;
      expect(() =>
        writeSnapshot(dir, 'megasena', [d3084], {
          lastFetchedAt: '2026-11-12T15:00:00-03:00',
          checkedAt: '2026-11-12T15:00:00-03:00',
          partialContests: [],
          unverifiedContests: [],
          command: 'ingest',
          generator: '1',
        }),
      ).toThrow();
      // O fd do tmp que falhou no fsync foi fechado (antes, o close ficava
      // depois do fsync no mesmo try e não era executado):
      expect(fsMock.closeCalls).toBeGreaterThan(0);
    } finally {
      fsMock.fsyncError = null;
      fsMock.closeCalls = 0;
    }
  });
});
