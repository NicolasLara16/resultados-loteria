import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { ContestCard } from '@/components/lottery/ContestCard';
import { JsonLd } from '@/components/lottery/JsonLd';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { breadcrumbJsonLd } from '@/components/lottery/structured-data';

import { getLottery } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';

export const revalidate = 60; // docs/17 §2.5 (era 120, D24): página 1 é a mais sensível

const BASE_URL = process.env.SITE_URL ?? '';

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };
  const estado = await getDrawService().listRange(lottery.id, 1);
  if (estado.state === 'unavailable') {
    return { title: `Histórico ${lottery.name}`, robots: { index: false, follow: true } };
  }
  return {
    title: `Histórico de resultados da ${lottery.name}`,
    description: `Todos os concursos da ${lottery.name} arquivados neste portal, com paginação de 20 em 20.`,
    alternates: { canonical: `/${lottery.slug}/historico` },
  };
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

  return (
    <Container className="py-8 sm:py-12">
      <JsonLd
        data={[
          breadcrumbJsonLd(BASE_URL, [
            { name: 'Início', path: '/' },
            { name: lottery.name, path: `/${lottery.slug}` },
            { name: 'Histórico', path: `/${lottery.slug}/historico` },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `Histórico ${lottery.name}`,
            inLanguage: 'pt-BR',
          },
        ]}
      />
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
