/**
 * Testes de snapshot (1 concurso a partir da F1), fixture repository e CLI
 * `ingest latest --lottery=quina` com HTTP local mockado (sem rede externa).
 */
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { adaptCaixaQuina } from '../../lotteries/quina/adapter';
import { readSnapshot } from '../repository/read';
import { withLock, writeSnapshot } from '../repository/store';
import { EXIT_OK, runLatest } from '../ingest/run';
import { createFixtureRepository } from '../repository/fixture';

const FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'quina');

function loadFixture(name: string): {
  raw: unknown;
  body: string;
  meta: { url: string; fetchedAt: string; sha256: string; httpStatus: number };
} {
  const body = readFileSync(join(FIXTURES_DIR, name), 'utf8');
  const meta = JSON.parse(
    readFileSync(join(FIXTURES_DIR, name.replace(/\.json$/, '.meta.json')), 'utf8'),
  ) as {
    url: string;
    fetchedAt: string;
    sha256: string;
    httpStatus: number;
  };
  return { raw: JSON.parse(body) as unknown, body, meta };
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('Quina 3.1-B: snapshot F1, fixture repository e CLI latest (HTTP mockado)', () => {
  const tempDirs: string[] = [];
  const servers: Server[] = [];

  afterEach(async () => {
    for (const s of servers.splice(0)) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
    for (const d of tempDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('store grava e readSnapshot lê snapshot de 1 concurso da Quina (7164)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'quina-snap-'));
    tempDirs.push(dir);
    const f = loadFixture('7164.caixa.json');
    const draw = adaptCaixaQuina(f.raw, {
      kind: 'caixa-oficial',
      url: f.meta.url,
      fetchedAt: f.meta.fetchedAt,
      verifiedOfficial: true,
      sha256: f.meta.sha256,
    });

    await withLock(dir, 'quina', 'test-snapshot', async () => {
      writeSnapshot(dir, 'quina', [draw], {
        lastFetchedAt: f.meta.fetchedAt,
        checkedAt: f.meta.fetchedAt,
        partialContests: [],
        unverifiedContests: [],
        command: 'latest',
      });
    });

    const outcome = await readSnapshot(dir, 'quina');
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.draws).toHaveLength(1);
      expect(outcome.draws[0]?.contest).toBe(7164);
      expect(outcome.meta.lottery).toBe('quina');
      expect(outcome.meta.count).toBe(1);
    }
  });

  it('createFixtureRepository lê as fixtures reais da Quina pelo registry', async () => {
    const repo = createFixtureRepository();
    const res = await repo.read('quina');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.draws.map((d) => d.contest)).toEqual([1, 7043, 7051, 7164]);
    }
  });

  it('CLI runLatest (--lottery=quina) ingere concurso 7164 de servidor HTTP local mockado', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'quina-cli-'));
    tempDirs.push(dir);
    const f = loadFixture('7164.caixa.json');

    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      if (req.url === '/quina') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(f.body);
        return;
      }
      const match = /^\/quina\/(\d+)$/.exec(req.url ?? '');
      if (match) {
        const cloned = { ...(f.raw as Record<string, unknown>), numero: Number(match[1]) };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cloned));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const fetchLocal = async (url: string) => {
      const response = await fetch(url);
      const body = await response.text();
      return {
        status: response.status,
        body,
        sha256: sha256(body),
        url,
      };
    };

    const exitCode = await runLatest(
      {
        dataDir: dir,
        lottery: 'quina',
        dryRun: false,
        nowIso: '2026-11-11T10:00:00-03:00',
        sources: ['caixaPrimary'],
        sourceBases: { caixaPrimary: baseUrl },
        clock: {
          now: () => new Date(0),
          sleep: async () => {}, // teste: sem atraso real entre GETs
        },
      },
      fetchLocal,
    );

    expect(exitCode).toBe(EXIT_OK);
    const outcome = await readSnapshot(dir, 'quina');
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.draws.length).toBeGreaterThanOrEqual(1);
      const latest = outcome.draws[outcome.draws.length - 1];
      expect(latest?.contest).toBe(7164);
      expect(latest?.numbers).toEqual([26, 30, 50, 62, 65]);
    }
  });
});
