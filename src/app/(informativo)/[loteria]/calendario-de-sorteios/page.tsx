import type { Metadata, ResolvingMetadata } from 'next';

import { EditorialArticle } from '@/components/lottery/editorial-article';
import {
  editorialCopy,
  editorialRoute,
  isEditorialPublished,
} from '@/components/lottery/editorial-registry';
import { renderizarPagina } from '@/components/lottery/editorial-render';
import { getLottery } from '@/lotteries/core/registry';
import { absoluteUrl, SITE_NAME } from '@/lib/seo/site';
import type { EditorialPage } from '@/lotteries/core/editorial';

/** Modelo da rota editorial HÍBRIDA (Etapa 4C/E; docs/19 §2.2 item 6, D17). */
const PAGE: Extract<EditorialPage, 'calendario-de-sorteios'> = 'calendario-de-sorteios';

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
  // HÍBRIDA: depende do snapshot (próximo concurso + últimos 5) — gerada em
  // runtime com o volume real (docs/17 §2.5, C6: [] para rotas de dados).
  return [];
}

/** `/[slug]/calendario-de-sorteios` (revalidate 600 — acompanha nextDrawDate). */
export const revalidate = 600;

export default async function CalendarioSorteiosPage({ params }: PageProps) {
  const { loteria } = await params;
  return <EditorialArticle slug={loteria} page={PAGE} />;
}
