import type { Metadata, ResolvingMetadata } from 'next';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { ContestCard } from '@/components/lottery/ContestCard';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { formatDateBR } from '@/components/lottery/format';
import { toNextMetadata } from '@/components/lottery/metadata-next';

import { getLottery } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { JsonLd } from '@/lib/seo/json-ld';
import { breadcrumbJsonLd, itemListJsonLd } from '@/lib/seo/jsonld';
import { historyMetadata, unavailableMetadata } from '@/lib/seo/metadata';
import { absoluteUrl, getSiteUrl } from '@/lib/seo/site';

export const revalidate = 60; // docs/17 §2.5 (era 120, D24): página 1 é a mais sensível

/**
 * Sem `generateStaticParams` o Next 16 trata a rota como DINÂMICA (ƒ: SSR a
 * cada request, `no-store`, sem ISR nem cache de CDN). Lista vazia = gerada
 * sob demanda e cacheada por `revalidate` (D56/D61; revisão adm-eng, build
 * de 18/11), como o hub e a paginação.
 */
export function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata(
  { params }: PageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };
  const estado = await getDrawService().listRange(lottery.id, 1);
  const images = (await parent).openGraph?.images;
  // Etapa D (docs/18 §1.2/§1.5): p.1 INDEXÁVEL com o intervalo REAL da página;
  // unavailable/not-found mantêm 200 noindex (D28).
  if (estado.state === 'unavailable' || estado.state === 'not-found') {
    return toNextMetadata(unavailableMetadata(lottery, `/${lottery.slug}/historico`), images);
  }
  const itens = estado.data.items;
  return toNextMetadata(
    historyMetadata(lottery, {
      page: 1,
      firstContest: itens.at(-1)?.contest,
      lastContest: itens[0]?.contest,
      firstDrawDate: itens.at(-1)?.drawDate,
      lastDrawDate: itens[0]?.drawDate,
    }),
    images,
  );
}

/** Histórico página 1 (docs/10 §2, Tela 4): mais recentes primeiro. */
export default async function HistoricoPage({ params }: PageProps) {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) notFound();

  const service = getDrawService();
  const estado = await service.listRange(lottery.id, 1);
  if (estado.state === 'not-found') notFound();

  // Status por modalidade (docs/17 §2.4): leitura tolerante, nunca lança.
  const status = await service.getStatus(lottery.id);
  const comDado = estado.state === 'ok' || estado.state === 'stale';
  const indicador = resolverIndicador({
    status,
    dataState: estado.state,
    reason: estado.state === 'stale' ? estado.reason : null,
    expectedContest: estado.state === 'stale' ? estado.expectedContest : null,
  });

  // JSON-LD (etapa D): ItemList com os concursos REAIS da página + Breadcrumb
  // IGUAL à trilha visível; só com SITE_URL (URL absoluta obrigatória, D62).
  const base = getSiteUrl();
  const comDadoJsonLd = base !== '' && comDado ? estado.data.items : null;

  return (
    <Container className="py-8 sm:py-12">
      {/* docs/18 §1.6: trilha VISÍVEL = itens do BreadcrumbList (mesmos itens). */}
      <nav aria-label="Trilha de navegação" className="text-sm text-text-muted">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: navegação de documento completo */}
        <a href="/" className="underline-offset-2 hover:underline">
          Início
        </a>{' '}
        /{' '}
        <a href={`/${lottery.slug}`} className="underline-offset-2 hover:underline">
          {lottery.name}
        </a>{' '}
        / <span aria-current="page">Histórico</span>
      </nav>
      {comDadoJsonLd !== null && (
        <JsonLd
          node={[
            breadcrumbJsonLd([
              { name: 'Início', url: absoluteUrl('/') },
              { name: lottery.name, url: absoluteUrl(`/${lottery.slug}`) },
              { name: 'Histórico', url: absoluteUrl(`/${lottery.slug}/historico`) },
            ]),
            itemListJsonLd(
              comDadoJsonLd.map((item) => ({
                name: `Concurso ${item.contest} · ${formatDateBR(item.drawDate)}`,
                url: absoluteUrl(`/${lottery.slug}/concurso/${item.contest}`),
              })),
            ),
          ]}
        />
      )}
      <h1 className="text-2xl font-bold sm:text-3xl">Histórico · {lottery.name}</h1>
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
              {/* listRange: o stale da página 1 refere-se ao último concurso;
                  docs/19 §1.3 item 2: modo `contexto` quando o selo já diz
                  "Fonte indisponível". */}
              <StaleBanner
                reason={estado.reason}
                drawDate={estado.data.items[0]?.drawDate ?? ''}
                expectedContest={estado.expectedContest}
                modo={indicador.selo?.fonteIndisponivel ? 'contexto' : 'completo'}
                ultimoContest={estado.data.items[0]?.contest ?? null}
              />
            </div>
          )}
          <p className="mt-2 text-sm text-text-muted">
            Página 1 de {estado.data.totalPages} · {estado.data.totalDraws} concursos arquivados
            (ordem decrescente).
          </p>
          <div className="mt-6 space-y-4">
            {estado.data.items.map((item) => (
              <ContestCard
                key={item.contest}
                lotterySlug={lottery.slug}
                lotteryName={lottery.name}
                summary={item}
              />
            ))}
          </div>
          <nav aria-label="Paginação do histórico" className="mt-8">
            <ul className="flex flex-wrap gap-3">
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
