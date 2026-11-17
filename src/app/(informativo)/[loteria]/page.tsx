import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/layout/Container';
import { DrawNumbers } from '@/components/lottery/DrawNumbers';
import { FallbackWarning } from '@/components/lottery/FallbackWarning';
import { JsonLd } from '@/components/lottery/JsonLd';
import { PrizeTable } from '@/components/lottery/PrizeTable';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { formatBRLFromCents, formatDateBR } from '@/components/lottery/format';
import { getLottery, type LotteryModule } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import type { DataState } from '@/data/types';
import type { Draw } from '@/lotteries/core/types';

export const revalidate = 60; // docs/17 §2.5 (era 120, D24)

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };

  const estado = await getDrawService().getLatest(lottery.id);
  if (estado.state === 'unavailable') {
    // docs/10 §4: 200 com noindex (nunca 404 — evita desindexação).
    return { title: `${lottery.name}`, robots: { index: false, follow: true } };
  }
  const suffix = estado.state === 'stale' ? ' (atualização pendente — dado datado)' : '';
  return {
    title: `${lottery.name}${suffix}`,
    description: lottery.seo.description,
    alternates: { canonical: `/${lottery.slug}` },
  };
}

export function generateStaticParams() {
  // Hubs por modalidade habilitada: gerados sob demanda com ISR (revalidate 120, D24).
  return [];
}

/**
 * Hub da modalidade (docs/10 §2, Tela 2): último concurso com os 4 estados.
 * Rotas dinâmicas por slug exato (R2): /MEGA-SENA etc. → 404 via notFound().
 */
export default async function LoteriaPage({ params }: PageProps) {
  const { loteria } = await params;
  const lottery: LotteryModule | undefined = getLottery(loteria);
  if (!lottery) notFound();

  const estado: DataState<Draw> = await getDrawService().getLatest(lottery.id);
  // Status por modalidade (docs/17 §2.4): leitura tolerante, nunca lança.
  const status = await getDrawService().getStatus(lottery.id);
  const comDado = estado.state === 'ok' || estado.state === 'stale';
  const indicador = resolverIndicador({
    status,
    dataState: estado.state,
    reason: estado.state === 'stale' ? estado.reason : null,
    expectedContest: estado.state === 'stale' ? estado.expectedContest : null,
  });
  const carimboFallback = comDado
    ? estado.snapshot.checkedAt || estado.data.source.fetchedAt
    : null;

  return (
    <Container className="py-8 sm:py-12">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `Resultados ${lottery.name}`,
          inLanguage: 'pt-BR',
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">{lottery.name}</h1>
        {estado.state === 'ok' && estado.data.status === 'parcial' && (
          <Badge tone="accent" themeToken={lottery.slug}>
            Rateio em apuração
          </Badge>
        )}
      </div>
      {/* docs/19 §1.3 item 1: barra compacta logo abaixo do <h1>. */}
      <div className="mt-3">
        <UpdateStatus
          status={status}
          dataState={estado.state}
          reason={estado.state === 'stale' ? estado.reason : null}
          expectedContest={estado.state === 'stale' ? estado.expectedContest : null}
          carimboFallback={carimboFallback}
          themeToken={lottery.slug}
        />
      </div>

      {(estado.state === 'ok' || estado.state === 'stale') && (
        <>
          {estado.state === 'stale' && (
            <div className="mt-4">
              {/* docs/19 §1.3 item 2: quando o selo do UpdateStatus já
                  anuncia "Fonte indisponível", o StaleBanner entra em modo
                  `contexto` (sem duplicar a frase). */}
              <StaleBanner
                reason={estado.reason}
                drawDate={estado.data.drawDate}
                expectedContest={estado.expectedContest}
                modo={indicador.selo?.fonteIndisponivel ? 'contexto' : 'completo'}
                ultimoContest={estado.data.contest}
              />
            </div>
          )}
          <Card className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Concurso {estado.data.contest}</h2>
              <p className="text-sm text-text-muted">{formatDateBR(estado.data.drawDate)}</p>
            </div>
            {estado.data.location && (
              <p className="mt-1 text-sm text-text-muted">
                Sorteio realizado em{' '}
                {[estado.data.location.city, estado.data.location.place]
                  .filter(Boolean)
                  .join(' — ')}
                .
              </p>
            )}
            <div className="mt-4">
              <DrawNumbers
                numbers={estado.data.numbers}
                drawOrder={estado.data.drawOrder}
                themeToken={lottery.slug}
              />
            </div>
            {estado.data.accumulated && (
              <p className="mt-3">
                <Badge tone="accent" themeToken={lottery.slug}>
                  ACUMULOU
                </Badge>
              </p>
            )}
            {estado.data.status === 'parcial' && (
              <p className="mt-3 text-sm text-text-muted">
                Rateio em apuração pela CAIXA: os valores oficiais serão exibidos após a
                homologação.
              </p>
            )}
            {estado.data.nextDrawDate && (
              <p className="mt-3 text-sm text-text-muted">
                Próximo concurso previsto: {estado.data.nextContest ?? 'a definir'} ·{' '}
                {formatDateBR(estado.data.nextDrawDate)}
                {typeof estado.data.nextEstimateCents === 'number' &&
                  ` · estimativa ${formatBRLFromCents(estado.data.nextEstimateCents)}`}
              </p>
            )}
            <div className="mt-4">
              <FallbackWarning source={estado.data.source} />
            </div>
            {estado.data.status === 'completo' && estado.data.prizes.length > 0 && (
              <div className="mt-6">
                <PrizeTable
                  prizes={estado.data.prizes}
                  accumulated={estado.data.accumulated}
                  status={estado.data.status}
                  themeToken={lottery.slug}
                />
              </div>
            )}
            <div className="mt-6">
              {/* MV2-04 (docs/19 §6.4): CTA >= 44×44 — D21: cruza root layout,
                  recarga completa obrigatória, nunca next/link. */}
              <Button href={`/${lottery.slug}/conferir`}>Conferir apostas da {lottery.name}</Button>
            </div>
          </Card>
        </>
      )}

      {estado.state === 'unavailable' && (
        <div className="mt-6">
          {/* docs/19 §1.3 item 2: o selo "Sem dados ainda" é do UpdateStatus
              ÚNICO abaixo do h1 (sem duplicar selo/role=status aqui). */}
          <UnavailableNotice reason={estado.reason} />
          <div className="mt-6">
            {/* MV2-04: CTA >= 44×44 (D21: documento completo, nunca next/link). */}
            <Button href={`/${lottery.slug}/conferir`}>Conferir apostas da {lottery.name}</Button>
          </div>
        </div>
      )}
    </Container>
  );
}
