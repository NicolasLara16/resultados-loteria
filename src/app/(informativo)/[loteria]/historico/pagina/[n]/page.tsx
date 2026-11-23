import type { Metadata, ResolvingMetadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { ContestCard } from '@/components/lottery/ContestCard';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { toNextMetadata } from '@/components/lottery/metadata-next';
import { getLottery } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { historyMetadata, unavailableMetadata } from '@/lib/seo/metadata';

export const revalidate = 3600; // D24: páginas antigas mudam raramente
export const dynamicParams = true;

interface PageProps {
  params: Promise<{ loteria: string; n: string }>;
}

export async function generateMetadata(
  { params }: PageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { loteria, n } = await params;
  const lottery = getLottery(loteria);
  if (!lottery || !/^[1-9][0-9]{0,3}$/.test(n)) return { title: 'Página não encontrada' };
  const page = Number(n);
  const estado = await getDrawService().listRange(lottery.id, page);
  // Etapa D (D57): p. ≥ 2 → noindex,follow (e FORA do sitemap — já é o caso).
  if (estado.state === 'not-found') {
    return { title: `Histórico ${lottery.name}`, robots: { index: false, follow: true } };
  }
  const images = (await parent).openGraph?.images;
  if (estado.state === 'unavailable') {
    return toNextMetadata(
      unavailableMetadata(lottery, `/${lottery.slug}/historico/pagina/${page}`),
      images,
    );
  }
  const itens = estado.data.items;
  return toNextMetadata(
    historyMetadata(lottery, {
      page,
      firstContest: itens.at(-1)?.contest,
      lastContest: itens[0]?.contest,
      firstDrawDate: itens.at(-1)?.drawDate,
      lastDrawDate: itens[0]?.drawDate,
    }),
    images,
  );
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

  const service = getDrawService();
  const estado = await service.listRange(lottery.id, page);
  if (estado.state === 'not-found') notFound();

  // Status por modalidade (docs/17 §2.4): leitura tolerante, nunca lança.
  const status = await service.getStatus(lottery.id);
  const comDado = estado.state === 'ok' || estado.state === 'stale';
  // UX-8(c) (docs/19 §1.3 matriz): o StaleBanner convive SEM duplicar a frase
  // do UpdateStatus — modo `contexto` quando o selo já anuncia a causa.
  const staleEmContexto =
    estado.state === 'stale' &&
    (resolverIndicador({
      status,
      dataState: estado.state,
      reason: estado.reason,
      expectedContest: estado.expectedContest,
    }).selo?.fonteIndisponivel ??
      false);

  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">
        Histórico · {lottery.name} · página {page}
      </h1>
      {/* docs/19 §1.3 item 1: barra compacta logo abaixo do <h1>. */}
      <div className="mt-3">
        <UpdateStatus
          status={status}
          dataState={estado.state}
          reason={estado.state === 'stale' ? estado.reason : null}
          expectedContest={estado.state === 'stale' ? estado.expectedContest : null}
          carimboFallback={comDado ? estado.snapshot.checkedAt : null}
          themeToken={lottery.slug}
        />
      </div>

      {estado.state === 'unavailable' ? (
        <div className="mt-6">
          <UnavailableNotice reason={estado.reason} />
        </div>
      ) : (
        <>
          {estado.state === 'stale' && (
            <div className="mt-4">
              {/* UX-8(c): mesmo contrato de /historico p.1 — contexto quando
                  o selo já diz "Fonte indisponível", completo caso contrário. */}
              <StaleBanner
                reason={estado.reason}
                drawDate={estado.data.items[0]?.drawDate ?? ''}
                expectedContest={estado.expectedContest}
                modo={staleEmContexto ? 'contexto' : 'completo'}
                ultimoContest={estado.data.items[0]?.contest ?? null}
              />
            </div>
          )}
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
