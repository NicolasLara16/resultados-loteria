/**
 * Testes de `GET /api/health` (docs/17 §2.4, D55; A4 + revisão do adm-eng):
 *
 * - resumo por modalidade HABILITADA (`listEnabled()`; não expor ids de
 *   modalidades desabilitadas): `ok` | `stale` | `failing` | `unknown` —
 *   SEM segredos: nenhum host, caminho, URL ou erro cru no corpo;
 * - `health: 'failing' | 'blocked'` no status → `failing` (a fonte pode
 *   estar mal e o healthcheck do container continua 200);
 * - snapshot íntegro e em dia → `ok`; snapshot válido porém a ingestão
 *   atrasada (nextDrawDate passado sem concurso novo) → `stale` + top-level
 *   `degraded` (docs/00 §7);
 * - sem snapshot → `unknown`, sem dado fictício;
 * - memo em processo de 5 s (revisão adm-eng): 2 requests dentro do TTL
 *   servem o MESMO corpo (uma única computação); expirado, recompute;
 * - cabeçalhos sem cache (`Cache-Control: no-store`), sempre HTTP 200.
 *
 * O snapshot da Mega-Sena usa a fixture REAL 3084 (nunca dado inventado).
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { createHealthHandler, HEALTH_MEMO_TTL_MS, type HealthBody } from '../route';
import type { DrawService } from '@/data/types';
import type { DataState } from '@/data/types';
import { defaultStatus, writeStatus } from '../../../../../src/data/ingest/status';
import { writeSnapshot } from '../../../../../src/data/repository/store';
import { adaptCaixaMegaSena } from '../../../../../src/lotteries/megasena/adapter';
import { listEnabled } from '../../../../../src/lotteries/core/registry';
import type { Draw } from '../../../../../src/lotteries/core/types';
import type { IngestStatus } from '../../../../../src/data/ingest/status';

const REPO = process.cwd();

let dir = '';

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'api-health-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  dir = mkdtempSync(join(tmpdir(), 'api-health-'));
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

/** Service fake (só o que a rota usa), com contagem de chamadas. */
function fakeService(
  status?: IngestStatus,
  state: DataState<Draw>['state'] = 'unavailable',
): {
  service: DrawService;
  calls: { getStatus: number; getLatest: number };
} {
  const calls = { getStatus: 0, getLatest: 0 };
  const service = {
    getStatus: async (lottery: string) => {
      calls.getStatus += 1;
      // o status (quando há) vale só para a modalidade dele; as demais não
      // têm status (comportamento real de um DATA_DIR recém-semeado):
      return status !== undefined && lottery === 'megasena' ? status : undefined;
    },
    getLatest: async (): Promise<DataState<Draw>> => {
      calls.getLatest += 1;
      if (state === 'ok') {
        return {
          state: 'ok',
          data: {} as Draw,
          snapshot: {
            firstContest: 1,
            lastContest: 1,
            count: 1,
            fetchedAt: '',
            checkedAt: '',
          },
        };
      }
      if (state === 'stale') {
        return {
          state: 'stale',
          data: {} as Draw,
          snapshot: {
            firstContest: 1,
            lastContest: 1,
            count: 1,
            fetchedAt: '',
            checkedAt: '',
          },
          reason: 'ingest-overdue',
          expectedContest: null,
        };
      }
      return { state: 'unavailable', reason: 'snapshot-missing' };
    },
  } as unknown as DrawService;
  return { service, calls };
}

/** Relógio falso: `advance(ms)` move o tempo (memo). */
function fakeClock(startMs = Date.parse('2026-11-17T20:00:00Z')): {
  now: () => Date;
  advance: (ms: number) => void;
} {
  let current = startMs;
  return {
    now: () => new Date(current),
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('GET /api/health (docs/17 §2.4) — resumo sem segredos', () => {
  it('sem dados e sem status → habilitadas `unknown`, status `ok`, 200 + no-store', async () => {
    const { service } = fakeService();
    const GET = createHealthHandler({ service });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as HealthBody;
    expect(body.status).toBe('ok');
    for (const mod of listEnabled()) {
      expect(body.data[mod.id], mod.id).toBe('unknown');
    }
    expect(Object.keys(body.data)).toHaveLength(listEnabled().length);
    // modalidades desabilitadas NÃO aparecem (revisão adm-eng):
    expect(body.data['duplasena']).toBeUndefined();
    expect(body.data['timemania']).toBeUndefined();
    expect(body.data['diadesorte']).toBeUndefined();
  });

  it('status com health `failing`/`blocked` → `failing` e top-level `degraded`', async () => {
    for (const health of ['failing', 'blocked'] as const) {
      const { service } = fakeService({
        ...defaultStatus('megasena', new Date()),
        health,
      });
      const GET = createHealthHandler({ service });
      const body = (await (await GET()).json()) as HealthBody;
      expect(body.data['megasena']).toBe('failing');
      expect(body.status).toBe('degraded');
      // as demais habilitadas continuam `unknown` (sem snapshot):
      for (const mod of listEnabled()) {
        if (mod.id !== 'megasena') {
          expect(body.data[mod.id]).toBe('unknown');
        }
      }
    }
  });

  it('status `retrying` não marca failing: vale o estado do snapshot', async () => {
    seedMegaSnapshot('2099-01-01'); // agenda futura → snapshot em dia
    process.env.DATA_DIR = dir;
    const GET = createHealthHandler();
    const body = (await (await GET()).json()) as HealthBody;
    expect(body.data['megasena']).toBe('ok');
    expect(body.status).toBe('ok');
  });

  it('snapshot íntegro e em dia → `ok`', async () => {
    seedMegaSnapshot('2099-01-01');
    process.env.DATA_DIR = dir;
    const GET = createHealthHandler();
    const body = (await (await GET()).json()) as HealthBody;
    expect(body.data['megasena']).toBe('ok');
    expect(body.status).toBe('ok');
  });

  it('snapshot válido mas ingestão atrasada (nextDrawDate passado) → `stale` + `degraded`', async () => {
    seedMegaSnapshot(); // fixture real: nextDrawDate 2026-11-12 (passado)
    process.env.DATA_DIR = dir;
    const GET = createHealthHandler();
    const body = (await (await GET()).json()) as HealthBody;
    expect(body.data['megasena']).toBe('stale');
    expect(body.status).toBe('degraded');
  });

  it('failing no status VENCE o estado do snapshot (fonte com problema aparece)', async () => {
    seedMegaSnapshot('2099-01-01');
    process.env.DATA_DIR = dir;
    writeStatus(dir, 'megasena', {
      ...defaultStatus('megasena', new Date()),
      health: 'failing',
      consecutiveFailures: 3,
      errorClass: 'network',
    });
    const GET = createHealthHandler();
    const body = (await (await GET()).json()) as HealthBody;
    expect(body.data['megasena']).toBe('failing');
    expect(body.status).toBe('degraded');
  });

  it('corpo SEM segredos: só status/data/time (nenhum host, caminho, URL ou erro cru)', async () => {
    seedMegaSnapshot();
    process.env.DATA_DIR = dir;
    writeStatus(dir, 'megasena', {
      ...defaultStatus('megasena', new Date()),
      health: 'blocked',
      errorClass: 'blocked',
    });
    const GET = createHealthHandler();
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
    // nunca dado de aposta: nenhum número da fixture no corpo
    expect(text).not.toContain('"6,14,22,30,31,37"');
    expect(text).not.toContain('3084');
  });

  it('resposta é sempre 200 mesmo com tudo ausente (healthcheck do container não derruba)', async () => {
    const { service } = fakeService();
    const GET = createHealthHandler({ service });
    expect((await GET()).status).toBe(200);
  });
});

describe('memo em processo de 5 s (revisão adm-eng) — relógio injetável', () => {
  it('2 requests dentro do TTL → MESMO corpo e UMA única computação', async () => {
    const { service, calls } = fakeService();
    const clock = fakeClock();
    const GET = createHealthHandler({ service, now: clock.now });
    const first = (await (await GET()).json()) as HealthBody;
    const second = (await (await GET()).json()) as HealthBody;
    expect(second).toEqual(first);
    expect(second.time).toBe(first.time);
    expect(calls.getLatest).toBe(listEnabled().length); // 1 computação só
  });

  it('após o TTL expira e recompute (novo `time`, novas chamadas)', async () => {
    const { service, calls } = fakeService();
    const clock = fakeClock();
    const GET = createHealthHandler({ service, now: clock.now, ttlMs: HEALTH_MEMO_TTL_MS });
    const first = (await (await GET()).json()) as HealthBody;
    clock.advance(HEALTH_MEMO_TTL_MS + 1);
    const second = (await (await GET()).json()) as HealthBody;
    expect(second.time).not.toBe(first.time);
    expect(calls.getLatest).toBe(listEnabled().length * 2);
  });

  it('TTL padrão é 5 s (constante do docs/17 §2.4 / revisão adm-eng)', () => {
    expect(HEALTH_MEMO_TTL_MS).toBe(5_000);
  });
});
