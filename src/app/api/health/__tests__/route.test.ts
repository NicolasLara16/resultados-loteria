/**
 * Testes de `GET /api/health` (docs/17 §2.4, D55; A4):
 *
 * - resumo por modalidade (`listWithData()`): `ok` | `stale` | `failing` |
 *   `unknown` — SEM segredos: nenhum host, caminho, URL ou erro cru no corpo;
 * - `health: 'failing' | 'blocked'` no status → `failing` (a fonte pode
 *   estar mal e o healthcheck do container continua 200);
 * - snapshot íntegro e em dia → `ok`; snapshot válido porém a ingestão
 *   atrasada (nextDrawDate passado sem concurso novo) → `stale` + top-level
 *   `degraded` (docs/00 §7);
 * - sem snapshot → `unknown`, sem dado fictício;
 * - cabeçalhos sem cache (`Cache-Control: no-store`), sempre HTTP 200.
 *
 * O `DATA_DIR` é um temporário fora do repositório, populado com a fixture
 * REAL da Mega-Sena 3084 (nunca dado inventado).
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { GET } from '../route';
import { defaultStatus, writeStatus } from '../../../../../src/data/ingest/status';
import { writeSnapshot } from '../../../../../src/data/repository/store';
import { adaptCaixaMegaSena } from '../../../../../src/lotteries/megasena/adapter';
import { listWithData } from '../../../../../src/lotteries/core/registry';
import type { Draw } from '../../../../../src/lotteries/core/types';

const REPO = process.cwd();

let dir = '';

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'api-health-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  dir = mkdtempSync(join(tmpdir(), 'api-health-'));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Snapshot REAL da fixture 3084 (opcionalmente com agenda futura → 'ok'). */
function seedMegaSnapshot(nextDrawDate?: string): void {
  const fixtures = join(REPO, 'tests', 'fixtures', 'megasena');
  const raw = JSON.parse(readFileSync(join(fixtures, '3084.caixa.json'), 'utf8')) as Record<
    string,
    unknown
  >;
  const meta = JSON.parse(readFileSync(join(fixtures, '3084.caixa.meta.json'), 'utf8')) as {
    url: string;
    fetchedAt: string;
  };
  const draw = adaptCaixaMegaSena(raw as unknown, {
    kind: 'caixa-oficial',
    url: meta.url,
    fetchedAt: meta.fetchedAt,
    verifiedOfficial: true,
  }) as unknown as Record<string, unknown>;
  if (nextDrawDate !== undefined) {
    draw.nextDrawDate = nextDrawDate;
    draw.nextContest = 3085;
  }
  writeSnapshot(dir, 'megasena', [draw as unknown as Draw], {
    lastFetchedAt: meta.fetchedAt,
    checkedAt: meta.fetchedAt,
    partialContests: [],
    unverifiedContests: [],
    command: 'ingest',
  });
}

interface HealthBody {
  status: string;
  data: Record<string, string>;
  time: string;
}

async function getHealth(): Promise<{ res: Response; body: HealthBody }> {
  process.env.DATA_DIR = dir;
  const res = await GET();
  const body = (await res.json()) as HealthBody;
  return { res, body };
}

describe('GET /api/health (docs/17 §2.4) — resumo sem segredos', () => {
  it('sem dados e sem status → todas as modalidades `unknown`, status `ok`, 200 + no-store', async () => {
    const { res, body } = await getHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(body.status).toBe('ok');
    for (const mod of listWithData()) {
      expect(body.data[mod.id], mod.id).toBe('unknown');
    }
    expect(Object.keys(body.data)).toHaveLength(7);
  });

  it('status com health `failing`/`blocked` → `failing` e top-level `degraded`', async () => {
    for (const health of ['failing', 'blocked'] as const) {
      const failing = { ...defaultStatus('megasena', new Date()), health };
      writeStatus(dir, 'megasena', failing);
      const { body } = await getHealth();
      expect(body.data['megasena']).toBe('failing');
      expect(body.status).toBe('degraded');
      // as demais modalidades continuam `unknown` (sem snapshot):
      for (const mod of listWithData()) {
        if (mod.id !== 'megasena') {
          expect(body.data[mod.id]).toBe('unknown');
        }
      }
      rmSync(join(dir, 'megasena'), { recursive: true, force: true });
    }
  });

  it('status `retrying` não marca failing: vale o estado do snapshot', async () => {
    seedMegaSnapshot('2099-01-01'); // agenda futura → snapshot em dia
    writeStatus(dir, 'megasena', {
      ...defaultStatus('megasena', new Date()),
      health: 'retrying',
      consecutiveFailures: 1,
    });
    const { body } = await getHealth();
    expect(body.data['megasena']).toBe('ok');
    expect(body.status).toBe('ok');
  });

  it('snapshot íntegro e em dia → `ok`', async () => {
    seedMegaSnapshot('2099-01-01');
    const { body } = await getHealth();
    expect(body.data['megasena']).toBe('ok');
    expect(body.status).toBe('ok');
  });

  it('snapshot válido mas ingestão atrasada (nextDrawDate passado) → `stale` + `degraded`', async () => {
    seedMegaSnapshot(); // fixture real: nextDrawDate 2026-11-12 (passado)
    const { body } = await getHealth();
    expect(body.data['megasena']).toBe('stale');
    expect(body.status).toBe('degraded');
  });

  it('failing no status VENCE o estado do snapshot (fonte com problema aparece)', async () => {
    seedMegaSnapshot('2099-01-01');
    writeStatus(dir, 'megasena', {
      ...defaultStatus('megasena', new Date()),
      health: 'failing',
      consecutiveFailures: 3,
      errorClass: 'network',
    });
    const { body } = await getHealth();
    expect(body.data['megasena']).toBe('failing');
    expect(body.status).toBe('degraded');
  });

  it('corpo SEM segredos: só status/data/time (nenhum host, caminho, URL ou erro cru)', async () => {
    seedMegaSnapshot();
    writeStatus(dir, 'megasena', {
      ...defaultStatus('megasena', new Date()),
      health: 'blocked',
      errorClass: 'blocked',
    });
    process.env.DATA_DIR = dir;
    const res = await GET();
    const text = JSON.stringify(await res.json());
    for (const secret of [
      'servicebus2',
      'servicebus3',
      'guidi',
      'herokuapp',
      'caixa.gov.br',
      'status.json',
      'url',
      'stack',
      'message',
    ]) {
      expect(text.toLowerCase()).not.toContain(secret);
    }
    // nunca dado de aposta: nenhum número de dezena da fixture no corpo
    expect(text).not.toContain('"6,14,22,30,31,37"');
    expect(text).not.toContain('3084');
  });
});
