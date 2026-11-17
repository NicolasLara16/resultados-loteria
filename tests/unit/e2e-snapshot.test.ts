/**
 * Teste do helper B1: o snapshot gerado por buildE2eSnapshot passa pela
 * MESMA leitura verificada de produção (createDrawRepository — sha256,
 * manifesto cli '1', sem lacunas, docs/09 §1.3/§4.4).
 */
import { rmSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createDrawRepository } from '../../src/data/repository/read';
import { createDrawService } from '../../src/data/service';
import { readStatus } from '../../src/data/ingest/status';
import {
  buildE2eSnapshot,
  buildE2eStatusOnlySnapshot,
  E2E_LOTOFACIL_CONTEST,
  E2E_LOTOMANIA_CONTEST,
  E2E_QUINA_CONTEST,
} from '../support/build-e2e-snapshot';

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
    expect(result.quinaContest).toBe(E2E_QUINA_CONTEST);
    expect(result.lotofacilContest).toBe(E2E_LOTOFACIL_CONTEST);
    expect(result.lotomaniaContest).toBe(E2E_LOTOMANIA_CONTEST);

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

    // Quina: 1 concurso REAL (7164) contíguo, lido pela MESMA leitura de produção.
    const quina = await createDrawService(createDrawRepository(dir)).getByNumber(
      'quina',
      E2E_QUINA_CONTEST,
    );
    expect(quina.state).toBe('ok');
    if (quina.state === 'ok') {
      expect(quina.data.numbers).toEqual([26, 30, 50, 62, 65]);
      expect(quina.data.drawDate).toBe('2026-11-10');
    }

    // Lotofácil (PR D34): 1 concurso REAL (3826), mesma leitura de produção.
    const lotofacil = await createDrawService(createDrawRepository(dir)).getByNumber(
      'lotofacil',
      E2E_LOTOFACIL_CONTEST,
    );
    expect(lotofacil.state).toBe('ok');
    if (lotofacil.state === 'ok') {
      expect(lotofacil.data.numbers).toEqual([
        1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 21, 22, 24, 25,
      ]);
      expect(lotofacil.data.drawDate).toBe('2026-11-10');
    }

    // Lotomania (PR 3 do 3.1-5): 1 concurso REAL (2997), mesma leitura de
    // produção. "00" → 0 (D13); 7 faixas do rateio real (D46).
    const lotomania = await createDrawService(createDrawRepository(dir)).getByNumber(
      'lotomania',
      E2E_LOTOMANIA_CONTEST,
    );
    expect(lotomania.state).toBe('ok');
    if (lotomania.state === 'ok') {
      expect(lotomania.data.numbers).toEqual([
        3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 76, 78, 79, 81, 82, 98,
      ]);
      expect(lotomania.data.drawDate).toBe('2026-11-09');
      expect(lotomania.data.prizes.map((p) => p.tier)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    }
  });

  it('grava status.json de E2E com a proveniência REAL da fixture (docs/17 §3.3)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'loterias-e2e-'));
    await buildE2eSnapshot(dir);
    for (const [lottery, contest, fixtureDir, health] of [
      ['megasena', 3084, 'megasena', 'ok'],
      ['quina', E2E_QUINA_CONTEST, 'quina', 'failing'], // BAIXA-3: selo "Fonte indisponível"
      ['lotofacil', E2E_LOTOFACIL_CONTEST, 'lotofacil', 'ok'],
      ['lotomania', E2E_LOTOMANIA_CONTEST, 'lotomania', 'ok'],
    ] as const) {
      const meta = JSON.parse(
        readFileSync(join('tests', 'fixtures', fixtureDir, `${contest}.caixa.meta.json`), 'utf8'),
      ) as { fetchedAt: string };
      const status = readStatus(dir!, lottery);
      expect(status, `status.json de ${lottery}`).toBeDefined();
      // Carimbo = data REAL da captura da fixture (nunca relógio de teste).
      expect(status?.lastSuccessAt).toBe(meta.fetchedAt);
      expect(status?.lastContest).toBe(contest);
      expect(status?.health).toBe(health);
      expect(status?.lottery).toBe(lottery);
    }
  });

  it('volume SÓ de status (BAIXA-3): status real, sem draws — service fica unavailable', async () => {
    dir = mkdtempSync(join(tmpdir(), 'loterias-e2e-'));
    await buildE2eStatusOnlySnapshot(dir);
    const status = readStatus(dir!, 'megasena');
    expect(status?.health).toBe('ok');
    expect(status?.lastContest).toBe(3084);
    // Sem snapshot: DataState unavailable (o selo "Sem dados ainda" do E2E).
    const service = createDrawService(createDrawRepository(dir));
    expect((await service.getLatest('megasena')).state).toBe('unavailable');
  });

  it('prepara o volume canônico .data-e2e (Mega + Quina + Lotofácil + Lotomania) usado pelo build e pelo Playwright', async () => {
    const resultado = await buildE2eSnapshot('.data-e2e');
    expect(resultado.count).toBe(5);
    expect(resultado.quinaContest).toBe(E2E_QUINA_CONTEST);
    expect(resultado.lotofacilContest).toBe(E2E_LOTOFACIL_CONTEST);
    expect(resultado.lotomaniaContest).toBe(E2E_LOTOMANIA_CONTEST);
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
