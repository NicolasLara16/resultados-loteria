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
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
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
  forceRemoveLockWithToken,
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
  runUnlock,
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

/** Deferred simples para pontos de pausa de interleaving (testes de corrida). */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Plantar um lease EXPIRADO com dono morto no MESMO host (cenário N1).
 * O mtime é a frescura real (heartbeat via utimes), então ele também é
 * envelhecido para o lease aparecer VENCIDO nas mensagens. */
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
  const old = new Date(Date.now() - 20 * 60_000);
  utimesSync(lockPath, old, old); // mtime vencido (frescura = mtime)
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

  it('reauditoria N1: DOIS escritores — o segundo FALHA com código 5 (pid/host/idade na mensagem) e NUNCA toma; release não apaga lock alheio', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    const firstToken = await withLock(dir, 'megasena', 'primeiro', async (token) => {
      // Segundo escritor tenta ENQUANTO o primeiro renova (heartbeat 20 ms):
      await expect(withLock(dir, 'megasena', 'segundo', async () => 1)).rejects.toThrow(
        /ocupado por pid \d+ em .+ \(lease/,
      );
      // O lock no disco ainda é o do primeiro:
      const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string; pid: number };
      expect(lease.token).toBe(token);
      expect(lease.pid).toBe(process.pid);
      // Simula ROUBO: outro processo substitui o arquivo com OUTRO token
      // (expirado e com pid morto — NEM ASSIM é tomado automaticamente).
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
    // O release (rename CAS: token alheio no movido → devolve sem sobrescrever)
    // NÃO apagou o lock alheio:
    const afterRelease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(afterRelease.token).toBe('token-roubado');
    // e um novo `withLock` recusa o lease de outrem SEM tomá-lo:
    await expect(withLock(dir, 'megasena', 'novo-dono', async () => 'ok')).rejects.toThrow(
      LockBusyError,
    );
    const intact = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(intact.token).toBe('token-roubado'); // intacto, nunca tomado
    // Sem resíduo do release (o movido foi devolvido ao lugar):
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.releasing-'))).toBe(
      false,
    );
  });

  it('reauditoria N1: lease VENCIDO com dono morto no MESMO host NUNCA é tomado automaticamente', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    let fnRan = false;
    await expect(
      withLock(dir, 'megasena', 'cobiçoso', async () => {
        fnRan = true;
        return 'ok';
      }),
    ).rejects.toThrow(/ocupado por pid 999999999 em .+ \(lease VENCIDO há \d+ s\)/);
    expect(fnRan).toBe(false); // o dono morto não transfere o lock
    // O lease vencido segue INTACTO no disco:
    const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(lease.token).toBe('morto');
  });

  it('reauditoria N1: heartbeat NÃO sobrescreve lease alheio — só renova o próprio', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    await withLock(
      dir,
      'megasena',
      'hold',
      async () => {
        // Outro processo substitui o arquivo por um lease alheio FRESCO:
        writeFileSync(
          lockPath,
          JSON.stringify({
            token: 'alheio',
            pid: 999_999_999,
            hostname: hostname(),
            startedAt: new Date().toISOString(),
            renewedAt: new Date().toISOString(),
            command: 'alheio',
          }),
          'utf8',
        );
        const before = (JSON.parse(readFileSync(lockPath, 'utf8')) as { renewedAt: string })
          .renewedAt;
        await new Promise((resolve) => setTimeout(resolve, 80)); // heartbeat de 20 ms
        const after = (JSON.parse(readFileSync(lockPath, 'utf8')) as { renewedAt: string })
          .renewedAt;
        expect(after).toBe(before); // o alheio NÃO foi tocado
      },
      { heartbeatMs: 20 },
    );
    // E o release (token ≠ nosso no movido) NÃO apagou o lock alheio:
    const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(lease.token).toBe('alheio');
    // Sem resíduo do release (o movido foi devolvido ao lugar):
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.releasing-'))).toBe(
      false,
    );
  });

  it('reauditoria N1: 8 promessas concorrentes reais sobre lease vencido — NENHUMA toma e nenhuma executa fn', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'morto');
    let fnRuns = 0;
    const outcomes = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) =>
        withLock(dir, 'megasena', `concorrente-${i}`, async () => {
          fnRuns += 1;
          return i;
        }),
      ),
    );
    expect(outcomes.every((o) => o.status === 'rejected')).toBe(true);
    for (const outcome of outcomes) {
      expect((outcome as PromiseRejectedResult).reason).toBeInstanceOf(LockBusyError);
    }
    expect(fnRuns).toBe(0);
    // O lease vencido segue intacto (ninguém moveu, apagou ou sobrescreveu):
    const lease = JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string };
    expect(lease.token).toBe('morto');
    const files = readdirSync(join(dir, 'megasena'));
    expect(files.some((f) => f.startsWith('.lock.expired-'))).toBe(false);
    expect(files.some((f) => f.startsWith('.lock.recovery'))).toBe(false);
  });

  it('veredito final: DOIS unlocks concorrentes (interleaving com gancho) — só um remove, nenhum apaga lease novo', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'orfao-T0');
    const aRead = deferred();
    const aDone = deferred();
    const results: Array<'removed' | 'gone' | 'token-changed'> = [];

    // Operador A: lê o lease T0 e renomeia/confere/remove.
    const promiseA = forceRemoveLockWithToken(dir, 'megasena', 'orfao-T0', {
      beforeRename: () => {
        aRead.resolve(); // sinaliza que A já leu
      },
    }).then((r) => {
      results.push(r);
      aDone.resolve(); // A terminou (removeu)
      return r;
    });
    await aRead.promise;

    // Operador B: leu o MESMO lease T0, mas só renomeia DEPOIS de A terminar —
    // o rename de B dá ENOENT (A já removeu): B remove NADA.
    const promiseB = forceRemoveLockWithToken(dir, 'megasena', 'orfao-T0', {
      beforeRename: async () => {
        await aDone.promise;
      },
    }).then((r) => {
      results.push(r);
      return r;
    });

    const [resA, resB] = await Promise.all([promiseA, promiseB]);
    expect([resA, resB].sort()).toEqual(['gone', 'removed']); // só UM remove
    expect(results).toContain('removed');
    expect(readdirSync(join(dir, 'megasena')).includes('.lock')).toBe(false);
    // Nenhum resíduo de unlock:
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.unlocking-'))).toBe(
      false,
    );
  });

  it('veredito final: unlock que move um lease NOVO de outrem (token diverge) o DEVOLVE intacto e não remove nada', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    writeExpiredDeadLease(lockPath, 'orfao-T0');
    const outcome = await forceRemoveLockWithToken(dir, 'megasena', 'orfao-T0', {
      beforeRename: () => {
        // Um adquirente fresco publicou um lease NOVO na janela entre a
        // leitura do operador e o rename: o rename vai mover ESSE arquivo.
        writeFileSync(
          lockPath,
          JSON.stringify({
            token: 'lease-novo-de-outrem',
            pid: process.pid,
            hostname: hostname(),
            startedAt: new Date().toISOString(),
            renewedAt: new Date().toISOString(),
            command: 'outro',
          }),
          'utf8',
        );
      },
    });
    expect(outcome).toBe('token-changed');
    // O lease NOVO de outrem está INTACTO no lugar (devolvido sem sobrescrever):
    expect((JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string }).token).toBe(
      'lease-novo-de-outrem',
    );
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.unlocking-'))).toBe(
      false,
    );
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
    await expect(withLock(dir, 'megasena', 'novo', async () => 'ok')).rejects.toThrow(
      /em outra-vps\.example/,
    );
  });

  it('veredito final: heartbeat renova o PRÓPRIO lease via utimes (mtime avança, conteúdo inalterado)', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    await withLock(
      dir,
      'megasena',
      'com-heartbeat',
      async () => {
        const contentBefore = readFileSync(lockPath, 'utf8');
        const mtimeBefore = statSync(lockPath).mtimeMs;
        await new Promise((resolve) => setTimeout(resolve, 80)); // heartbeat de 20 ms
        const mtimeAfter = statSync(lockPath).mtimeMs;
        // O mtime (frescura real) avança e o CONTEÚDO nunca é reescrito:
        expect(mtimeAfter).toBeGreaterThanOrEqual(mtimeBefore);
        expect(readFileSync(lockPath, 'utf8')).toBe(contentBefore);
      },
      { heartbeatMs: 20 },
    );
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
    clock: {
      now: () => new Date(0),
      sleep: async () => {}, // teste: sem atraso real entre GETs (assert em teste próprio)
    },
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

  it('reauditoria N1: persist confere lockIsOurs IMEDIATAMENTE antes de gravar — leitura do lock falhando aborta com código 5 e nada é gravado', async () => {
    const fetchFn = localFetch(respondWith('3084.caixa.json'));
    fsMock.failRead = (path) => path.endsWith('.lock'); // o token do arquivo é ilegível
    try {
      const code = await runContest(options(dir), 3084, fetchFn);
      expect(code).toBe(5); // LockLostError → EXIT_LOCK_BUSY
    } finally {
      fsMock.failRead = null;
    }
    // Falha fechada: nada foi publicado.
    expect(readdirSync(join(dir, 'megasena')).filter((f) => f.startsWith('draws.json'))).toEqual(
      [],
    );
    expect(readdirSync(join(dir, 'megasena')).filter((f) => f.startsWith('meta.json'))).toEqual([]);
  });
});

describe('CLI — unlock (lock órfão: SÓ operador, nunca automático)', () => {
  function plantLease(lockPath: string, token: string, pid: number, hostnameValue: string): void {
    writeFileSync(
      lockPath,
      JSON.stringify({
        token,
        pid,
        hostname: hostnameValue,
        startedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
        renewedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        command: 'operador-teste',
      }),
      'utf8',
    );
  }

  function lockToken(lockPath: string): string {
    return (JSON.parse(readFileSync(lockPath, 'utf8')) as { token: string }).token;
  }

  it('sem lock: código 0, nada a fazer', async () => {
    const code = await runUnlock(options(dir), { force: true, expectToken: 'x' });
    expect(code).toBe(0);
  });

  it('sem --force: mostra quem detém (com o token) e RECUSA (código 64) sem tocar no arquivo', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    plantLease(lockPath, 'orfao', 999_999_999, hostname());
    const code = await runUnlock(options(dir), {});
    expect(code).toBe(64);
    // O lock órfão segue INTACTO (recusa não remove):
    expect(lockToken(lockPath)).toBe('orfao');
  });

  it('--force SEM --expect-token recusa (código 64): a conferência do token é obrigatória', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    plantLease(lockPath, 'orfao', 999_999_999, hostname());
    const code = await runUnlock(options(dir), { force: true });
    expect(code).toBe(64);
    expect(lockToken(lockPath)).toBe('orfao'); // nada tocado
  });

  it('veredito final: --force com dono VIVO no MESMO host RECUSA SEMPRE (sem exceção)', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    plantLease(lockPath, 'vivo-aqui', process.pid, hostname()); // pid vivo
    // Nem --force, nem qualquer confirmação extra: dono vivo no mesmo host
    // não é derrubado — o caminho é finalizar o processo.
    const code = await runUnlock(options(dir), {
      force: true,
      expectToken: 'vivo-aqui',
    });
    expect(code).toBe(64);
    expect(lockToken(lockPath)).toBe('vivo-aqui'); // intacto
  });

  it('veredito final: --force --expect-token CORRETO com dono morto no mesmo host remove', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    plantLease(lockPath, 'orfao-morto', 999_999_999, hostname());
    const code = await runUnlock(options(dir), {
      force: true,
      expectToken: 'orfao-morto',
    });
    expect(code).toBe(0);
    expect(readdirSync(join(dir, 'megasena')).includes('.lock')).toBe(false);
    // Sem resíduo do rename de remoção:
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.unlocking-'))).toBe(
      false,
    );
  });

  it('veredito final: --force --expect-token DIVERGENTE NÃO remove (código 5) e o lease segue intacto', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    plantLease(lockPath, 'orfao-real', 999_999_999, hostname());
    const code = await runUnlock(options(dir), {
      force: true,
      expectToken: 'token-errado-do-operador',
    });
    expect(code).toBe(5); // token diverge no arquivo movido → nada removido
    expect(lockToken(lockPath)).toBe('orfao-real'); // devolvido intacto
    expect(readdirSync(join(dir, 'megasena')).some((f) => f.startsWith('.lock.unlocking-'))).toBe(
      false,
    );
  });

  it('veredito final: --force --expect-token correto com lease de OUTRO host remove', async () => {
    const lockPath = join(dir, 'megasena', '.lock');
    plantLease(lockPath, 'remoto', 999_999_999, 'outra-vps.example');
    const code = await runUnlock(options(dir), {
      force: true,
      expectToken: 'remoto',
    });
    expect(code).toBe(0);
    expect(readdirSync(join(dir, 'megasena')).includes('.lock')).toBe(false);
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

  it('sem snapshot: auto faz BOOTSTRAP de 1 concurso (docs/17 §2.2; não é backfill)', async () => {
    const code = await runAuto(options(dir), localFetch(respondWith('3084.caixa.json')));
    expect(code).toBe(0);
    expect(readExisting(dir, 'megasena').draws.map((d) => d.contest)).toEqual([3084]);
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
