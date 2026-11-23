import { describe, expect, it } from 'vitest';

import { toNextMetadata, toNextRobots } from '../metadata-next';
import { contestMetadata, unavailableMetadata } from '@/lib/seo/metadata';
import type { Draw } from '@/lotteries/core/types';

/**
 * Testes do adaptador PageMetadata → Metadata do Next (etapa D, docs/18
 * §1.2/§1.5). Os builders em si têm testes próprios (op-logica); aqui se
 * valida a CONVERSÃO de robots/canonical/OG/Twitter e a composição com um
 * builder real de concurso (fixture sintética, sem valor inventado).
 */
describe('toNextRobots (docs/18 §1.5, D57/D28)', () => {
  it('index → undefined (comportamento padrão do Next)', () => {
    expect(toNextRobots('index')).toBeUndefined();
  });

  it('noindex,follow → index:false follow:true (histórico p. ≥ 2, D57)', () => {
    expect(toNextRobots('noindex,follow')).toEqual({ index: false, follow: true });
  });

  it('noindex → index:false follow:true (parcial/unavailable, D28)', () => {
    expect(toNextRobots('noindex')).toEqual({ index: false, follow: true });
  });
});

const FIXTURE_DRAW: Draw = {
  lottery: 'megasena',
  contest: 3000,
  drawDate: '2025-09-10',
  special: false,
  numbers: [3, 17, 28, 41, 52, 59],
  extra: null,
  prizes: [{ tier: 1, description: 'Sena', winners: 1, prizeCents: 7_000_000 }],
  accumulated: false,
  status: 'completo',
  source: {
    kind: 'caixa-oficial',
    url: 'https://fixture.teste/caixa',
    fetchedAt: '2025-09-10T22:00:00-03:00',
    verifiedOfficial: true,
  },
};

describe('toNextMetadata (composição com builders reais)', () => {
  it('concurso indexável: canonical absoluta do builder, OG/Twitter completos', () => {
    const pm = contestMetadata({ name: 'Mega-Sena', slug: 'mega-sena' }, FIXTURE_DRAW, {
      siteUrl: 'https://portal.teste',
    });
    const md = toNextMetadata(pm);
    expect(md.title).toBe('Mega-Sena 3000: resultado de 10/09/2025');
    expect(md.alternates?.canonical).toBe('https://portal.teste/mega-sena/concurso/3000');
    expect(md.robots).toBeUndefined(); // index
    expect(md.openGraph).toMatchObject({
      title: pm.title,
      url: 'https://portal.teste/mega-sena/concurso/3000',
      siteName: 'Portal de Loterias',
      locale: 'pt_BR',
      type: 'website',
    });
    expect(md.twitter).toEqual({
      card: 'summary_large_image',
      title: pm.title,
      description: pm.description,
    });
  });

  it('unavailable: robots noindex e SEM número de concurso no metadata', () => {
    const pm = unavailableMetadata({ name: 'Quina', slug: 'quina' }, '/quina', {
      siteUrl: 'https://portal.teste',
    });
    const md = toNextMetadata(pm);
    expect(md.robots).toEqual({ index: false, follow: true });
    expect(md.title).toBe('Quina: resultados temporariamente indisponíveis');
    // P2: nenhum dado de sorteio (a página não tem draw).
    expect(JSON.stringify(md)).not.toMatch(/dezenas/i);
  });

  it('canonical SEM siteUrl (dev/E2E) sai relativa do builder, sem inventar host', () => {
    const pm = contestMetadata({ name: 'Quina', slug: 'quina' }, FIXTURE_DRAW);
    expect(pm.canonical).toBe('/quina/concurso/3000');
  });

  it('preserva imagens herdadas do segmento pai quando passadas a toNextMetadata (D60)', () => {
    const pm = contestMetadata({ name: 'Mega-Sena', slug: 'mega-sena' }, FIXTURE_DRAW, {
      siteUrl: 'https://portal.teste',
    });
    const herdada = [
      { url: 'https://portal.teste/mega-sena/opengraph-image', width: 1200, height: 630 },
    ];
    const md = toNextMetadata(pm, herdada);
    expect(md.openGraph?.images).toEqual(herdada);
  });
});
