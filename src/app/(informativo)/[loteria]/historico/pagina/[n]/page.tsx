import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { ContestCard } from '@/components/lottery/ContestCard';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { getLottery } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';

export const revalidate = 3600; // D24: páginas antigas mudam raramente
export const dynamicParams = true;

interface PageProps {
  params: Promise<{ loteria: string; n: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria, n } = await params;
  const lottery = getLottery(loteria);
  if (!lottery || !/^[1-9][0-9]{0,3}$/.test(n)) return { title: 'Página não encontrada' };
  const page = Number(n);
  const estado = await getDrawService().listRange(lottery.id, page);
  if (estado.state === 'unavailable' || estado.state === 'not-found') {
    return { title: `Histórico ${lottery.name}`, robots: { index: false, follow: true } };
  }
  return {
    title: `Histórico da ${lottery.name} · página ${page}`,
    description: `Concursos da ${lottery.name}, página ${page} de ${estado.data.totalPages}.`,
    alternates: { canonical: `/${lottery.slug}/historico/pagina/${page}` },
  };
}

export function generateStaticParams() {
  // Paginação profunda é gerada sob demanda (dynamicParams, D24).
  return [];
}

/** Histórico páginas 2+ (docs/02: paginação por path, canonical próprio). */
export default async function HistoricoPaginaPage({ params }: PageProps) {
  const { loteria, n } = await params;
  const lottery = getLottery(loteria);
  if (!lottery || !/^[1-9][0-9]{0,3}$/.test(n)) notFound();

  const page = Number(n);
  // Página 1 tem canonical próprio: /{loteria}/historico (evita duplicata, docs/10 §6.2).
  if (page === 1) permanentRedirect(`/${lottery.slug}/historico`);

  const estado = await getDrawService().listRange(lottery.id, page);
  if (estado.state === 'not-found') notFound();

  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">
        Histórico · {lottery.name} · página {page}
      </h1>

      {estado.state === 'unavailable' ? (
        <div className="mt-6">
          <UnavailableNotice reason={estado.reason} />
        </div>
      ) : (
        <>
          <p className="mt-2 text-sm text-text-muted">
            Página {estado.data.page} de {estado.data.totalPages} · {estado.data.totalDraws}{' '}
            concursos arquivados (ordem decrescente).
          </p>
          <div className="mt-6 space-y-4">
            {estado.data.items.map((item) => (
              <ContestCard
                key={item.contest}
                lotterySlug={lottery.slug}
                lotteryName={lottery.name}
                summary={item}
                themeToken={lottery.slug}
              />
            ))}
          </div>
          <nav aria-label="Paginação do histórico" className="mt-8">
            <ul className="flex flex-wrap gap-3">
              {estado.data.page > 1 && (
                <li>
                  <a
                    href={
                      estado.data.page === 2
                        ? `/${lottery.slug}/historico`
                        : `/${lottery.slug}/historico/pagina/${estado.data.page - 1}`
                    }
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-text no-underline hover:bg-surface-muted"
                  >
                    ← Página anterior
                  </a>
                </li>
              )}
              {estado.data.page < estado.data.totalPages && (
                <li>
                  <a
                    href={`/${lottery.slug}/historico/pagina/${estado.data.page + 1}`}
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-text no-underline hover:bg-surface-muted"
                  >
                    Próxima página →
                  </a>
                </li>
              )}
            </ul>
          </nav>
        </>
      )}
    </Container>
  );
}
