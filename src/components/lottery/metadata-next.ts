/**
 * Adaptador `PageMetadata` (builders puros de `src/lib/seo/metadata.ts`,
 * etapa B) → `Metadata` do Next (etapa D, docs/18 §1.2/§1.5/§1.7).
 *
 * - `index` → nada (comportamento padrão do Next);
 * - `noindex,follow` → `{ index: false, follow: true }` (D57);
 * - `noindex` → `{ index: false, follow: true }` (mesmo comportamento do
 *   `unavailable`/`parcial` anterior: 200 com `noindex` — D28).
 *
 * A canonical ABSOLUTA e os textos vêm SEMPRE do builder (nunca do Host
 * header, D62). Nada de dado do usuário entra aqui (apostas não existem no
 * servidor — P1/D21).
 */
import type { Metadata } from 'next';

import type { PageMetadata, RobotsDirective } from '@/lib/seo/metadata';

export function toNextRobots(directive: RobotsDirective): Metadata['robots'] {
  if (directive === 'index') {
    return undefined; // padrão: indexável
  }
  return { index: false, follow: true };
}

export type ParentOgImages = NonNullable<Metadata['openGraph']>['images'];

export function toNextMetadata(pm: PageMetadata, images?: ParentOgImages): Metadata {
  const robots = toNextRobots(pm.robots);
  return {
    title: pm.title,
    description: pm.description,
    alternates: { canonical: pm.canonical },
    ...(robots === undefined ? {} : { robots }),
    openGraph: {
      title: pm.openGraph.title,
      description: pm.openGraph.description,
      url: pm.openGraph.url,
      siteName: pm.openGraph.siteName,
      locale: pm.openGraph.locale,
      type: 'website',
      ...(images !== undefined ? { images } : {}),
    },
    twitter: {
      card: pm.twitter.card,
      title: pm.twitter.title,
      description: pm.twitter.description,
    },
  };
}
