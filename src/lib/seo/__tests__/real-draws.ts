/**
 * Helper dos testes de SEO (etapa B): `Draw` REAL por modalidade, adaptado
 * da fixture `.caixa.json` mais recente de cada modalidade habilitada
 * (nunca dado inventado; mesma técnica dos testes de ingestão).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Draw, LotteryId } from '../../../lotteries/core/types';
import { getById, listEnabled } from '../../../lotteries/core/registry';

const REPO = process.cwd();

/** Fixture `.caixa.json` de maior concurso da modalidade. */
function newestCaixaFixture(id: LotteryId): { body: string; url: string; fetchedAt: string } {
  const dir = join(REPO, 'tests', 'fixtures', id);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.caixa.json'))
    .sort((a, b) => Number(a.split('.')[0]) - Number(b.split('.')[0]));
  const chosen = files[files.length - 1];
  if (chosen === undefined) {
    throw new Error(`fixture ausente para ${id}`);
  }
  const body = readFileSync(join(dir, chosen), 'utf8');
  const meta = JSON.parse(
    readFileSync(join(dir, chosen.replace('.caixa.json', '.caixa.meta.json')), 'utf8'),
  ) as { url: string; fetchedAt: string };
  return { body, url: meta.url, fetchedAt: meta.fetchedAt };
}

/** Draw REAL da modalidade (adaptador oficial, fail-closed). */
export function realDraw(id: LotteryId): Draw {
  const mod = getById(id);
  if (!mod?.adapt) {
    throw new Error(`modalidade sem adapter: ${id}`);
  }
  const fixture = newestCaixaFixture(id);
  return mod.adapt(JSON.parse(fixture.body) as unknown, {
    kind: 'caixa-oficial',
    url: fixture.url,
    fetchedAt: fixture.fetchedAt,
    verifiedOfficial: true,
  });
}

/** Draw real + meta por modalidade HABILITADA (listEnabled). */
export function realEnabledDraws(): {
  mod: { id: LotteryId; name: string; slug: string };
  draw: Draw;
}[] {
  return listEnabled().map((mod) => ({
    mod: { id: mod.id, name: mod.name, slug: mod.slug },
    draw: realDraw(mod.id),
  }));
}
