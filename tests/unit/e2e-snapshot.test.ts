/**
 * Teste do helper B1: o snapshot gerado por buildE2eSnapshot passa pela
 * MESMA leitura verificada de produção (createDrawRepository — sha256,
 * manifesto cli '1', sem lacunas, docs/09 §1.3/§4.4).
 */
import { rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createDrawRepository } from '../../src/data/repository/read';
import { createDrawService } from '../../src/data/service';
import { buildE2eSnapshot } from '../support/build-e2e-snapshot';

let dir: string | null = null;

afterEach(() => {
  if (dir !== null) {
    rmSync(dir, { recursive: true, force: true });
    dir = null;
  }
});

describe('buildE2eSnapshot (B1)', () => {
  it('gera snapshot REAL (3080–3084) que passa na leitura de produção', async () => {
    dir = mkdtempSync(join(tmpdir(), 'loterias-e2e-'));
    const result = await buildE2eSnapshot(dir);
    expect(result.count).toBe(5);
    expect(result.firstContest).toBe(3080);
    expect(result.lastContest).toBe(3084);

    const service = createDrawService(createDrawRepository(dir), {
      // Relógio injetado (injeção mínima no service, docs/09 §7): fixado
      // dentro do dia de nextDrawDate do 3084 (2026-11-12), antes das 23:59
      // BRT — getLatest/listRange(1) ficam DETERMINISTICAMENTE ok, sem
      // alterar a regra de staleness de produção. O E2E real (sem relógio
      // injetado) aceita ok|stale — ver tests/support/build-e2e-snapshot.ts.
      now: () => new Date('2026-11-12T22:00:00-03:00'),
    });
    // Concurso passado: sempre ok (determinístico).
    for (const contest of [3080, 3081, 3082, 3083, 3084]) {
      const state = await service.getByNumber('megasena', contest);
      expect(state.state).toBe('ok');
    }
    // Fora da faixa: not-found (determinístico).
    expect((await service.getByNumber('megasena', 3085)).state).toBe('not-found');
    expect((await service.getByNumber('megasena', 3079)).state).toBe('not-found');
    // getLatest: com o relógio fixo no dia de nextDrawDate, ok determinístico.
    const latest = await service.getLatest('megasena');
    expect(latest.state).toBe('ok');
    if (latest.state === 'ok') {
      expect(latest.data.contest).toBe(3084);
      expect(latest.data.numbers).toEqual([6, 14, 22, 30, 31, 37]);
    }
    // listRange p. 1: 5 itens, decrescente.
    const page = await service.listRange('megasena', 1);
    expect(page.state).toBe('ok');
    if (page.state === 'ok') {
      expect(page.data.items.map((i) => i.contest)).toEqual([3084, 3083, 3082, 3081, 3080]);
      expect(page.data.totalPages).toBe(1);
    }
  });

  it('é idempotente (mesmo sha256 no manifesto)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'loterias-e2e-'));
    await buildE2eSnapshot(dir);
    const sha1 = JSON.parse(
      (await import('node:fs')).readFileSync(join(dir, 'megasena', 'meta.json'), 'utf8'),
    ) as { sha256: string };
    await buildE2eSnapshot(dir);
    const sha2 = JSON.parse(
      (await import('node:fs')).readFileSync(join(dir, 'megasena', 'meta.json'), 'utf8'),
    ) as { sha256: string };
    expect(sha2.sha256).toBe(sha1.sha256);
  });
});
