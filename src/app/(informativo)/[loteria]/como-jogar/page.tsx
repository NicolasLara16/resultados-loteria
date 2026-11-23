import type { Metadata, ResolvingMetadata } from 'next';

import { EditorialArticle } from '@/components/lottery/editorial-article';
import {
  editorialCopy,
  editorialRoute,
  isEditorialPublished,
} from '@/components/lottery/editorial-registry';
import { renderizarPagina } from '@/components/lottery/editorial-render';
import { getLottery, listEnabled } from '@/lotteries/core/registry';
import { absoluteUrl, getSiteUrl, SITE_NAME } from '@/lib/seo/site';
import type { EditorialPage } from '@/lotteries/core/editorial';

/** Modelo da rota editorial (Etapa 4C/E; docs/19 §2.2, D65). */
const PAGE: Extract<EditorialPage, 'como-jogar'> = 'como-jogar';

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata(
  { params }: PageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  const editorial = lottery ? editorialCopy(lottery.id) : undefined;
  if (!lottery || !editorial || !isEditorialPublished(lottery.id, PAGE)) {
    return { title: 'Página não encontrada' };
  }
  const dados = renderizarPagina(editorial, PAGE, lottery.rules!);
  const url = absoluteUrl(editorialRoute(lottery.slug, PAGE));
  const images = (await parent).openGraph?.images;
  return {
    title: dados.titulo,
    description: dados.descricao,
    alternates: { canonical: url },
    openGraph: {
      title: dados.titulo,
      description: dados.descricao,
      url,
      siteName: SITE_NAME,
      locale: 'pt_BR',
      type: 'website',
      ...(images !== undefined ? { images } : {}),
    },
    twitter: { card: 'summary_large_image', title: dados.titulo, description: dados.descricao },
  };
}

export function generateStaticParams() {
  // Copy editorial NÃO depende do snapshot (docs/19 §2.2): estático por
  // `listEnabled()` — sem DATA_DIR no build, nada de `unavailable` (C6).
  return listEnabled().map((m) => ({ loteria: m.slug }));
}

/** `/[slug]/como-jogar` (docs/19 §2.3 item 3: 450–650 palavras + tabela de rules). */
export default async function ComoJogarPage({ params }: PageProps) {
  const { loteria } = await params;
  void getSiteUrl;
  return <EditorialArticle slug={loteria} page={PAGE} />;
}
