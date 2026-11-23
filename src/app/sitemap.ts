import type { MetadataRoute } from 'next';

import { listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { editorialSitemapPaths } from '@/components/lottery/editorial-registry';
import { siteUrl } from '@/lib/site-url';

export const revalidate = 3600; // D24

const BASE_URL = siteUrl(); // D62: origem canônica, nunca o Host

/**
 * Sitemap (docs/10 §2/§6, D2): institucionais + hubs + conferidores
 * (INDEXÁVEIS, D2) + todos os concursos existentes por modalidade.
 * Indisponível → o service devolve [] (nunca lança) e o sitemap sai menor.
 *
 * D35 (docs/12 §5.4, F3 do docs/14): uma modalidade só entra no sitemap com
 * dados reais (`allContests(id) ≠ []`). Hub, conferidor e histórico de uma
 * modalidade habilitada SEM snapshot virariam páginas vazias indexáveis —
 * hoje saem TODOS (inclusive os concursos, que já seriam zero).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const service = getDrawService();
  const agora = new Date();

  const fixos: MetadataRoute.Sitemap = [
    { url: `${BASE_URL}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${BASE_URL}/sobre`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${BASE_URL}/politica-de-privacidade`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE_URL}/termos-de-uso`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${BASE_URL}/contato`, changeFrequency: 'yearly', priority: 0.2 },
  ];

  const porModalidade: MetadataRoute.Sitemap = [];
  for (const modulo of listEnabled()) {
    // D35: consulta ANTES de qualquer push — modalidade sem dados não entra.
    const concursos = await service.allContests(modulo.id);
    if (concursos.length === 0) {
      continue;
    }
    // D21 (lint): URLs de /conferir NUNCA saem de router.push — aqui é só
    // montagem de URL para o sitemap; hoisted em const para não casar com a
    // regra de navegação por template literal em .push().
    const conferirUrl = `${BASE_URL}/${modulo.slug}/conferir`;
    porModalidade.push(
      { url: `${BASE_URL}/${modulo.slug}`, changeFrequency: 'daily', priority: 0.9 },
      // D2: conferidor indexado ("conferir mega-sena" é intenção de busca forte).
      { url: conferirUrl, changeFrequency: 'daily', priority: 0.8 },
      { url: `${BASE_URL}/${modulo.slug}/historico`, changeFrequency: 'daily', priority: 0.6 },
    );
    for (const { contest, drawDate } of concursos) {
      porModalidade.push({
        url: `${BASE_URL}/${modulo.slug}/concurso/${contest}`,
        lastModified: drawDate, // data real do sorteio (lastModified do docs/03 §4)
        changeFrequency: 'yearly',
        priority: 0.7,
      });
    }
  }

  const editoriais: MetadataRoute.Sitemap = editorialSitemapPaths().map((path) => ({
    url: `${BASE_URL}${path}`,
    changeFrequency: 'monthly',
    priority: 0.5,
  }));

  return [
    ...fixos,
    ...porModalidade.map((e) => ({ ...e, lastModified: e.lastModified ?? agora })),
    ...editoriais,
  ];
}
