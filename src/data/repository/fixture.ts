/**
 * Repositório e service de FIXTURES (docs/09 §8): serve APENAS os concursos
 * reais capturados em `tests/fixtures/megasena/`, para testes e E2E do
 * op-front. NUNCA para produção — a produção lê o volume via
 * `createDrawRepository(dataDir)` / `getDrawService()` (read.ts/service.ts).
 *
 * Cada fixture carrega a resposta bruta byte a byte + `.meta.json`
 * { url, fetchedAt, sha256, httpStatus }; o adapt é o MESMO do módulo
 * Mega-Sena, então o front testa contra `Draw` idêntico ao de produção.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { getById } from '../../lotteries/core/registry';
import { createDrawService, type DrawServiceOptions } from '../service';
import type { DrawRepository, DrawService, SnapshotManifest } from '../types';

export interface FixtureMeta {
  url: string;
  fetchedAt: string;
  sha256: string;
  httpStatus: number;
}

export const DEFAULT_FIXTURES_DIR = join(process.cwd(), 'tests', 'fixtures', 'megasena');

/**
 * Lê as fixtures `.caixa.json` do diretório e devolve os `Draw` normalizados
 * (ordem crescente de contest), com `source` real de cada arquivo.
 */
export async function loadFixtureDraws(
  fixturesDir: string = DEFAULT_FIXTURES_DIR,
  lottery: LotteryId = 'megasena',
): Promise<Draw[]> {
  const lotteryModule = getById(lottery);
  if (!lotteryModule?.adapt) {
    throw new Error(`loadFixtureDraws: modalidade sem adapter registrado (${lottery})`);
  }
  const names = await readdir(fixturesDir);
  const draws: Draw[] = [];
  for (const name of names) {
    if (!name.endsWith('.caixa.json') || name.endsWith('.meta.json')) {
      continue;
    }
    const contestMatch = /^(\d+)\.caixa\.json$/.exec(name);
    if (!contestMatch) {
      continue;
    }
    const body = await readFile(join(fixturesDir, name), 'utf8');
    const meta = JSON.parse(
      await readFile(join(fixturesDir, name.replace(/\.json$/, '.meta.json')), 'utf8'),
    ) as FixtureMeta;
    const draw = lotteryModule.adapt(JSON.parse(body) as unknown, {
      kind: 'caixa-oficial',
      url: meta.url,
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
      sha256: meta.sha256,
    });
    draws.push(draw);
  }
  return draws.sort((a, b) => a.contest - b.contest);
}

/** `DrawRepository` sobre as fixtures (mesma interface do repositório real). */
export function createFixtureRepository(
  fixturesDir?: string,
): DrawRepository & { dataDir: string } {
  const defaultDir = fixturesDir ?? DEFAULT_FIXTURES_DIR;
  return {
    dataDir: defaultDir,
    async read(lottery: LotteryId) {
      const lotteryModule = getById(lottery);
      if (!lotteryModule?.adapt) {
        return { ok: false as const, reason: 'snapshot-missing' as const };
      }
      const dir = fixturesDir ?? join(process.cwd(), 'tests', 'fixtures', lottery);
      try {
        const draws = await loadFixtureDraws(dir, lottery);
        if (draws.length === 0) {
          return { ok: false as const, reason: 'snapshot-missing' as const };
        }
        const first = draws[0];
        const last = draws[draws.length - 1];
        const meta: SnapshotManifest = {
          schemaVersion: 1,
          lottery,
          sha256: last?.source.sha256 ?? '',
          count: draws.length,
          firstContest: first?.contest ?? 0,
          lastContest: last?.contest ?? 0,
          lastFetchedAt: last?.source.fetchedAt ?? '',
          checkedAt: last?.source.fetchedAt ?? '',
          partialContests: [],
          unverifiedContests: [],
          generator: { cli: 'fixture', schema: 1 },
        };
        return { ok: true as const, draws, meta };
      } catch {
        return { ok: false as const, reason: 'io' as const };
      }
    },
  };
}

/**
 * `DrawService` de fixtures, com a MESMA assinatura e a MESMA semântica de
 * estados do service de produção (docs/09 §2.2) — o op-front troca uma linha
 * para migrar de fixtures para o volume real.
 */
export function createFixtureService(
  fixturesDir: string = DEFAULT_FIXTURES_DIR,
  options: DrawServiceOptions = {},
): DrawService {
  return createDrawService(createFixtureRepository(fixturesDir), options);
}
