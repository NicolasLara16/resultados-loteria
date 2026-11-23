import type { Metadata, ResolvingMetadata } from 'next';

import { EditorialArticle } from '@/components/lottery/editorial-article';
import {
  editorialCopy,
  editorialRoute,
  isEditorialPublished,
} from '@/components/lottery/editorial-registry';
import { renderizarFaq } from '@/components/lottery/editorial-render';
import { getLottery, listEnabled } from '@/lotteries/core/registry';
import { absoluteUrl, SITE_NAME } from '@/lib/seo/site';
import type { EditorialPage } from '@/lotteries/core/editorial';

/** Modelo da rota editorial (Etapa 4C/E; docs/19 §2.2, D59/D65). */
const PAGE: Extract<EditorialPage, 'perguntas-frequentes'> = 'perguntas-frequentes';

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
  const faq = renderizarFaq(editorial, lottery.rules!);
  const url = absoluteUrl(editorialRoute(lottery.slug, PAGE));
  const images = (await parent).openGraph?.images;
  return {
    title: faq.titulo,
    description: faq.descricao,
    alternates: { canonical: url },
    openGraph: {
      title: faq.titulo,
      description: faq.descricao,
      url,
      siteName: SITE_NAME,
      locale: 'pt_BR',
      type: 'website',
      ...(images !== undefined ? { images } : {}),
    },
    twitter: { card: 'summary_large_image', title: faq.titulo, description: faq.descricao },
  };
}

export function generateStaticParams() {
  // Copy editorial NÃO depende do snapshot (docs/19 §2.2): estático por
  // `listEnabled()` — sem DATA_DIR no build, nada de `unavailable` (C6).
  return listEnabled().map((m) => ({ loteria: m.slug }));
}

/** `/[slug]/perguntas-frequentes` — FAQPage JSON-LD 1:1 com o visível (D59). */
export default async function PerguntasFrequentesPage({ params }: PageProps) {
  const { loteria } = await params;
  return <EditorialArticle slug={loteria} page={PAGE} />;
}
