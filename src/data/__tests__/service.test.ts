/**
 * Testes do L4: read.ts (verificação do snapshot), service.ts (estados
 * DataState, docs/09 §2.3) e fixture repository (só fixtures reais).
 *
 * Snapshots de teste são construídos a partir das FIXTURES REAIS de
 * tests/fixtures/megasena (2955, 3080 e 3084) — nenhum dado fictício.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Draw } from '../../lotteries/core/types';
import { createDrawRepository, sha256Hex } from '../repository/read';
import {
  createFixtureRepository,
  createFixtureService,
  DEFAULT_FIXTURES_DIR,
  loadFixtureDraws,
} from '../repository/fixture';
import { createDrawService, computeStaleReason, nowInSaoPaulo } from '../service';

let dir: string;

beforeEach(() => {
  dir = join(tmpdir(), `loterias-test-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
  mkdirSync(join(dir, 'megasena'), { recursive: true });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function writeSnapshot(draws: Draw[], generatorCli = 'fixture'): Promise<void> {
  const body = JSON.stringify({ schemaVersion: 1, lottery: 'megasena', draws });
  writeFileSync(join(dir, 'megasena', 'draws.json'), body, 'utf8');
  const last = draws[draws.length - 1];
  const first = draws[0];
  const meta = {
    schemaVersion: 1,
    lottery: 'megasena',
    sha256: sha256Hex(body),
    count: draws.length,
    firstContest: first?.contest ?? 0,
    lastContest: last?.contest ?? 0,
    lastFetchedAt: last?.source.fetchedAt ?? '',
    checkedAt: last?.source.fetchedAt ?? '',
    partialContests: [],
    unverifiedContests: [],
    generator: { cli: generatorCli, schema: 1 },
  };
  writeFileSync(join(dir, 'megasena', 'meta.json'), JSON.stringify(meta), 'utf8');
}

const FIXTURE_CONTESTS = [2955, 3080, 3081, 3082, 3083, 3084].sort((a, b) => a - b);

async function fixtureDraws(): Promise<Draw[]> {
  return loadFixtureDraws();
}

/** Ajusta o nextDrawDate do último concurso para "amanhã" (teste fica em dia). */
function withFutureNextDraw(draws: Draw[]): Draw[] {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  return draws.map((d, i) =>
    i === draws.length - 1 ? { ...d, nextDrawDate: tomorrow, nextContest: d.contest + 1 } : d,
  );
}

describe('fixture repository (docs/09 §8)', () => {
  it('lê as fixtures reais e devolve draws em ordem crescente com source real', async () => {
    const repo = createFixtureRepository();
    const outcome = await repo.read('megasena');
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.draws.map((d) => d.contest)).toEqual(FIXTURE_CONTESTS);
      const d3084 = outcome.draws.find((d) => d.contest === 3084);
      expect(d3084?.numbers).toEqual([6, 14, 22, 30, 31, 37]);
      expect(d3084?.source.verifiedOfficial).toBe(true);
      expect(d3084?.source.url).toContain('servicebus2');
    }
  });

  it('outra modalidade → snapshot-missing (falha fechada)', async () => {
    // Ciclo 3.2-3: a Dupla Sena AGORA tem bloco de dados e fixtures — o
    // exemplo de modalidade sem adapter passa a ser a Super Sete (sem módulo).
    const repo = createFixtureRepository();
    const outcome = await repo.read('supersete');
    expect(outcome).toEqual({ ok: false, reason: 'snapshot-missing' });
  });

  it('fixtureService tem a mesma assinatura de estados do service real', async () => {
    // Relógio injetado (ponto de injeção mínimo no service, docs/09 §7):
    // fixado dentro do dia de nextDrawDate do 3084 (2026-11-12), antes das
    // 23:59 BRT — getLatest é DETERMINISTICAMENTE ok, sem alterar a regra de
    // staleness de produção (computeStaleReason segue intacta, docs/09 §2.3).
    const service = createFixtureService(DEFAULT_FIXTURES_DIR, {
      now: () => new Date('2026-11-12T22:00:00-03:00'),
    });
    const latest = await service.getLatest('megasena');
    expect(latest.state).toBe('ok');
    if (latest.state === 'ok') {
      expect(latest.data.contest).toBe(3084);
      expect(latest.snapshot.lastContest).toBe(3084);
      // prev/next derivados de SnapshotInfo (sem I/O extra):
      expect(latest.snapshot.firstContest).toBe(2955);
    }
    const byNumber = await service.getByNumber('megasena', 3080);
    expect(byNumber.state).toBe('ok');
    if (byNumber.state === 'ok') expect(byNumber.data.accumulated).toBe(true);
    const notFound = await service.getByNumber('megasena', 3085);
    expect(notFound).toEqual({ state: 'not-found', requested: 3085, lastContest: 3084 });
    const page = await service.listRange('megasena', 1);
    expect(page.state).toBe('ok');
    if (page.state === 'ok') {
      expect(page.data.totalDraws).toBe(6);
      expect(page.data.items.map((i) => i.contest)).toEqual([3084, 3083, 3082, 3081, 3080, 2955]);
    }
    const outOfRange = await service.listRange('megasena', 2);
    expect(outOfRange.state).toBe('not-found');
    const recents = await service.recentContests('megasena', 2);
    expect(recents).toEqual([3084, 3083]);
    const all = await service.allContests('megasena');
    expect(all.map((c) => c.contest)).toEqual(FIXTURE_CONTESTS);
  });
});

describe('read.ts — verificação do snapshot (D23)', () => {
  it('snapshot íntegro (CLI, cli=1, sem lacunas) → ok', async () => {
    const draws = await fixtureDraws();
    await writeSnapshot([draws[draws.length - 1] as Draw], '1'); // concurso único: sem lacunas
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome.ok).toBe(true);
  });

  it('manifesto cli=fixture (forjado) → integrity (A2: sem exceção)', async () => {
    const draws = await fixtureDraws();
    await writeSnapshot(draws, 'fixture'); // histórico amostral com lacunas
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome).toEqual({ ok: false, reason: 'integrity' });
  });

  it('snapshot REAL da CLI (cli=1) com lacuna → integrity (docs/09 §1.3)', async () => {
    const draws = (await fixtureDraws()).filter((d) => d.contest !== 3080);
    await writeSnapshot(draws, '1'); // sem lacunas é invariante do snapshot real
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome).toEqual({ ok: false, reason: 'integrity' });
  });

  it('manifesto com lottery errada / sha256 ruim → integrity (A2)', async () => {
    const draws = await fixtureDraws();
    const single = draws[draws.length - 1] as Draw;
    await writeSnapshot([single], '1');
    const metaPath = join(dir, 'megasena', 'meta.json');
    writeFileSync(
      metaPath,
      JSON.stringify({ ...JSON.parse(readFileSync(metaPath, 'utf8')), lottery: 'quina' }),
      'utf8',
    );
    expect(await createDrawRepository(dir).read('megasena')).toEqual({
      ok: false,
      reason: 'integrity',
    });
    writeFileSync(
      metaPath,
      JSON.stringify({
        ...JSON.parse(readFileSync(metaPath, 'utf8')),
        lottery: 'megasena',
        sha256: 'zz',
      }),
      'utf8',
    );
    expect(await createDrawRepository(dir).read('megasena')).toEqual({
      ok: false,
      reason: 'integrity',
    });
  });

  it('sem snapshot → snapshot-missing', async () => {
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome).toEqual({ ok: false, reason: 'snapshot-missing' });
  });

  it('fixture completa adulterada em campo de exibição → integrity', async () => {
    await writeSnapshot(await fixtureDraws());
    const file = join(dir, 'megasena', 'draws.json');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('ESPAÇO DA SORTE', 'ESPAÇO ALTERADO'),
      'utf8',
    );
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome).toEqual({ ok: false, reason: 'integrity' });
  });

  it('snapshot íntegro com um byte trocado → integrity (falha fechada)', async () => {
    await writeSnapshot(await fixtureDraws());
    const file = join(dir, 'megasena', 'draws.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"completo"', '"completX"'), 'utf8');
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome).toEqual({ ok: false, reason: 'integrity' });
  });

  it('fixture completa adulterada em campo de exibição → integrity', async () => {
    await writeSnapshot(await fixtureDraws());
    const file = join(dir, 'megasena', 'draws.json');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('ESPAÇO DA SORTE', 'ESPAÇO ALTERADO'),
      'utf8',
    );
    const outcome = await createDrawRepository(dir).read('megasena');
    expect(outcome).toEqual({ ok: false, reason: 'integrity' });
  });

  it('sha256Hex determinístico', () => {
    expect(sha256Hex('abc')).toBe(sha256Hex('abc'));
    expect(sha256Hex('abc')).not.toBe(sha256Hex('abd'));
  });
});

describe('service sobre snapshot real — estados (docs/09 §2.3)', () => {
  /** Snapshot de um único concurso real (3084) com nextDrawDate no futuro. */
  async function writeSingleFutureSnapshot(): Promise<Draw> {
    const draws = await fixtureDraws();
    const latest = draws[draws.length - 1] as Draw;
    const [single] = withFutureNextDraw([latest]);
    await writeSnapshot([single as Draw], '1');
    return single as Draw;
  }

  it('em dia → ok em getLatest/getByNumber/listRange', async () => {
    await writeSingleFutureSnapshot();
    const service = createDrawService(createDrawRepository(dir));
    const latest = await service.getLatest('megasena');
    expect(latest.state).toBe('ok');
    const byNumber = await service.getByNumber('megasena', 3084);
    expect(byNumber.state).toBe('ok');
    const page = await service.listRange('megasena', 1);
    expect(page.state).toBe('ok');
  });

  it('sem snapshot → unavailable (nunca dado fabricado)', async () => {
    const service = createDrawService(createDrawRepository(dir));
    expect(await service.getLatest('megasena')).toEqual({
      state: 'unavailable',
      reason: 'snapshot-missing',
    });
    expect(await service.getByNumber('megasena', 3084)).toEqual({
      state: 'unavailable',
      reason: 'snapshot-missing',
    });
    expect(await service.listRange('megasena', 1)).toEqual({
      state: 'unavailable',
      reason: 'snapshot-missing',
    });
    expect(await service.recentContests('megasena', 50)).toEqual([]);
    expect(await service.allContests('megasena')).toEqual([]);
  });

  it('snapshot adulterado → integrity: sem último bom = unavailable', async () => {
    const draws = await fixtureDraws();
    const single = draws[draws.length - 1] as Draw;
    await writeSnapshot([single], '1');
    const file = join(dir, 'megasena', 'draws.json');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('ESPAÇO DA SORTE', 'ESPAÇO ALTERADO'),
      'utf8',
    );
    const service = createDrawService(createDrawRepository(dir));
    expect(await service.getLatest('megasena')).toEqual({
      state: 'unavailable',
      reason: 'integrity',
    });
  });

  it('integridade com último bom em memória → stale (integrity-last-good)', async () => {
    await writeSingleFutureSnapshot();
    const repo = createDrawRepository(dir);
    const service = createDrawService(repo);
    const before = await service.getLatest('megasena');
    expect(before.state).toBe('ok'); // carrega o último bom em memória
    writeFileSync(
      join(dir, 'megasena', 'draws.json'),
      readFileSync(join(dir, 'megasena', 'draws.json'), 'utf8').replace('"completo"', '"completX"'),
      'utf8',
    );
    const after = await service.getByNumber('megasena', 3084);
    expect(after.state).toBe('stale');
    if (after.state === 'stale') {
      expect(after.reason).toBe('integrity-last-good');
      expect(after.data.contest).toBe(3084); // dado real, datado
    }
  });

  it('A1: corrida com escritor — sha divergente tem retry de 50 ms', async () => {
    await writeSingleFutureSnapshot();
    const inner = createDrawRepository(dir);
    let calls = 0;
    const repo = {
      dataDir: dir,
      async read(lottery: 'megasena') {
        calls += 1;
        if (calls === 1) {
          // 1ª leitura: draws.json novo + meta.json antigo → sha diverge.
          return { ok: false as const, reason: 'integrity' as const };
        }
        // Retry (após 50 ms): o escritor terminou de atualizar o manifesto.
        return inner.read(lottery);
      },
    };
    const service = createDrawService(repo);
    const state = await service.getLatest('megasena');
    expect(state.state).toBe('ok'); // retry bem-sucedido, sem cair no último bom
    expect(calls).toBe(2);
  });

  it('A4: cache — mtime/sha iguais não relê o repository', async () => {
    await writeSingleFutureSnapshot();
    const inner = createDrawRepository(dir);
    let reads = 0;
    const repo = {
      dataDir: inner.dataDir,
      async read(lottery: 'megasena') {
        reads += 1;
        return inner.read(lottery);
      },
    };
    const service = createDrawService(repo);
    await service.getLatest('megasena');
    expect(reads).toBe(1);
    await service.getLatest('megasena');
    await service.getByNumber('megasena', 3084);
    await service.listRange('megasena', 1);
    expect(reads).toBe(1); // cache por mtime/sha256 evitou re-leitura
  });

  it('A4: concurso parcial há mais de 24 h → stale (ingest-overdue)', async () => {
    const draws = await fixtureDraws();
    const latest = draws[draws.length - 1] as Draw;
    const partial = { ...latest, status: 'parcial' as const, prizes: [], drawDate: '2026-01-01' };
    await writeSnapshot([partial], '1');
    const service = createDrawService(createDrawRepository(dir));
    const state = await service.getLatest('megasena');
    expect(state.state).toBe('stale');
    if (state.state === 'stale') {
      expect(state.reason).toBe('ingest-overdue');
    }
  });

  it('not-found acima do último e página fora da faixa', async () => {
    await writeSingleFutureSnapshot();
    const service = createDrawService(createDrawRepository(dir));
    expect(await service.getByNumber('megasena', 3085)).toEqual({
      state: 'not-found',
      requested: 3085,
      lastContest: 3084,
    });
    expect(await service.getByNumber('megasena', 0)).toEqual({
      state: 'not-found',
      requested: 0,
      lastContest: 3084,
    });
    const page2 = await service.listRange('megasena', 2);
    expect(page2).toEqual({ state: 'not-found', requested: 2, lastContest: 1 });
  });

  it('não inteiro é bug de quem chamou → RangeError (docs/09 §2.3)', async () => {
    const service = createDrawService(createDrawRepository(dir));
    await expect(service.getByNumber('megasena', 1.5)).rejects.toThrow(RangeError);
    await expect(service.listRange('megasena', 0.5)).rejects.toThrow(RangeError);
  });

  it('page 1 stale quando a ingestão está atrasada; em dia → ok', async () => {
    const draws = await fixtureDraws();
    const latest = draws[draws.length - 1];
    if (!latest) throw new Error('fixture ausente');
    // Simula ingestão atrasada: nextDrawDate anterior a hoje em QUALQUER fuso (a staleness
    // vence após 23:59 BRT, então "ontem em UTC" pode ser "hoje em BRT" à noite; usa-se 2 dias).
    const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    await writeSnapshot(
      [{ ...latest, nextDrawDate: yesterday, nextContest: latest.contest + 1 }],
      '1',
    );
    const service = createDrawService(createDrawRepository(dir));
    const p1 = await service.listRange('megasena', 1);
    expect(p1.state).toBe('stale');
    if (p1.state === 'stale') {
      expect(p1.reason).toBe('ingest-overdue');
      expect(p1.expectedContest).toBe(latest.contest + 1);
    }
    const latestState = await service.getLatest('megasena');
    expect(latestState.state).toBe('stale');
    // Com a ingestão em dia, page 1 é ok (e páginas > 1 nunca são stale).
    const [single] = withFutureNextDraw([latest]);
    await writeSnapshot([single as Draw], '1');
    const service2 = createDrawService(createDrawRepository(dir));
    const pAny = await service2.listRange('megasena', 1);
    expect(pAny.state).toBe('ok');
  });
});

describe('computeStaleReason / nowInSaoPaulo (docs/09 §2.3)', () => {
  it('fuso America/Sao_Paulo', () => {
    const { date, hour, weekday } = nowInSaoPaulo(new Date('2026-11-12T02:30:00Z')); // 23:30 BRT de 11/11
    expect(date).toBe('2026-11-11');
    expect(hour).toBe(23);
    expect(weekday).toBe(3); // quarta
  });

  it('stale após 23:59 do dia de nextDrawDate sem concurso novo', async () => {
    const draws = await fixtureDraws();
    const last = draws[draws.length - 1];
    if (!last) throw new Error('fixture ausente');
    const past = new Date('2026-11-13T03:30:00Z'); // 00:30 BRT de 13/11 → depois de 23:59 do dia 12
    expect(
      computeStaleReason(
        { ...last, nextDrawDate: '2026-11-12', nextContest: last.contest + 1 },
        last.source.fetchedAt,
        past,
      ),
    ).toBe('ingest-overdue');
    // Dentro da janela (dia ainda vigente): em dia.
    const before = new Date('2026-11-12T22:30:00Z'); // 19:30 BRT de 12/11
    expect(
      computeStaleReason(
        { ...last, nextDrawDate: '2026-11-12', nextContest: last.contest + 1 },
        last.source.fetchedAt,
        before,
      ),
    ).toBeNull();
    // Concurso novo já publicado: em dia.
    expect(
      computeStaleReason(
        { ...last, nextDrawDate: '2026-11-12', nextContest: last.contest },
        last.source.fetchedAt,
        past,
      ),
    ).toBeNull();
  });

  it('sem nextDrawDate: stale se checkedAt > 4 dias', async () => {
    const draws = await fixtureDraws();
    const last = draws[draws.length - 1];
    if (!last) throw new Error('fixture ausente');
    const old = new Date(Date.parse(last.source.fetchedAt) + 5 * 86_400_000);
    expect(
      computeStaleReason({ ...last, nextDrawDate: undefined }, last.source.fetchedAt, old),
    ).toBe('ingest-overdue');
    const fresh = new Date(Date.parse(last.source.fetchedAt) + 1 * 86_400_000);
    expect(
      computeStaleReason({ ...last, nextDrawDate: undefined }, last.source.fetchedAt, fresh),
    ).toBeNull();
  });
});
