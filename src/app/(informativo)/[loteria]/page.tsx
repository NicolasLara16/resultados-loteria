import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/layout/Container';
import { DrawNumbers } from '@/components/lottery/DrawNumbers';
import { FallbackWarning } from '@/components/lottery/FallbackWarning';
import { PrizeTable } from '@/components/lottery/PrizeTable';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { AdSlot } from '@/components/ads/AdSlot';
import { debugLayoutPreviewEnabled } from '@/components/ads/debug-preview';
import { formatBRLFromCents, formatDateBR } from '@/components/lottery/format';
import { toNextMetadata } from '@/components/lottery/metadata-next';
import { getLottery, type LotteryModule } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import type { DataState } from '@/data/types';
import type { Draw } from '@/lotteries/core/types';
import { JsonLd } from '@/lib/seo/json-ld';
import { collectionPageJsonLd } from '@/lib/seo/jsonld';
import { hubMetadata, unavailableMetadata } from '@/lib/seo/metadata';
import { getSiteUrl, SITE_NAME } from '@/lib/seo/site';
import { ModalitySubnav } from '@/components/lottery/ModalitySubnav';
import { editorialCopy, isEditorialPublished } from '@/components/lottery/editorial-registry';
import { renderizarPagina } from '@/components/lottery/editorial-render';

export const revalidate = 60; // docs/17 §2.5 (era 120, D24)

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };

  const estado = await getDrawService().getLatest(lottery.id);
  // Etapa D (docs/18 §1.2): builders puros — unavailable/not-found mantêm
  // 200 noindex (D28); ok/stale indexam com o último concurso REAL (S1–S3).
  if (estado.state === 'unavailable' || estado.state === 'not-found') {
    return toNextMetadata(unavailableMetadata(lottery, `/${lottery.slug}`));
  }
  return toNextMetadata(hubMetadata(lottery, estado.data));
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

  // Etapa D (D63): CollectionPage com o CONTEÚDO real do builder; só com
  // SITE_URL (o JSON-LD exige URL absoluta). E2E/dev não emite nada.
  const base = getSiteUrl();
  const seo = comDado ? hubMetadata(lottery, estado.data) : null;

  // 4C/E: bloco anti-thin do hub (publicação derivada, D65).
  const editorial = comDado ? editorialCopy(lottery.id) : undefined;
  const editorialSecoes =
    editorial !== null && editorial !== undefined && isEditorialPublished(lottery.id, 'hub')
      ? renderizarPagina(editorial, 'hub', lottery.rules!)
      : null;

  // 5A (docs/19 §4.1/§8.2, D66): slots INATIVOS — adsEnabled={false} na Fase
  // 04 inteira (null → 0 nós no HTML). O modo debugLayoutPreview só liga com
  // as DUAS envs de teste (ADS_DEBUG_LAYOUT=1 E ADS_DEBUG_E2E_BUILD=1) —
  // guarda do M-1 (docs/13): produção real nunca define a segunda, então o
  // preview fica desligado mesmo se ADS_DEBUG_LAYOUT vazar; o build E2E do
  // momento B define as duas e continua funcionando.
  const debugProps = {
    adsEnabled: false as const,
    debugLayoutPreview: debugLayoutPreviewEnabled(),
  };

  return (
    <Container className="py-8 sm:py-12">
      {base !== '' && seo !== null && (
        <JsonLd
          node={collectionPageJsonLd({
            name: `Resultados ${lottery.name}`,
            url: seo.canonical,
            description: seo.description,
            site: { name: SITE_NAME, url: base },
          })}
        />
      )}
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

          {/* 4C/E (docs/19 §2.3 item 1): BLOCO ANTI-THIN do hub — resumo
              editorial derivado da copy 4B (published via D65: não publicada
              retira o bloco, nunca o dado). Contagem de palavras gateada no E2E. */}
          {editorialSecoes !== null &&
            editorialSecoes.secoes.map((secao, si) => (
              <article key={si} className="mt-8 max-w-3xl">
                <h2 className="text-lg font-semibold">{secao.titulo}</h2>
                <div className="mt-2 space-y-3">
                  {secao.blocos.map((bloco, bi) => {
                    if (bloco.tipo === 'paragrafo') {
                      return (
                        <p key={bi} className="text-sm leading-relaxed text-text">
                          {bloco.texto}
                        </p>
                      );
                    }
                    if (bloco.tipo === 'lista') {
                      return (
                        <ul key={bi} className="list-disc space-y-1 pl-5 text-sm text-text">
                          {(bloco.itens ?? []).map((item, ii) => (
                            <li key={ii}>{item}</li>
                          ))}
                        </ul>
                      );
                    }
                    return null;
                  })}
                </div>
              </article>
            ))}

          <div className="mt-8 border-t border-border pt-6">
            {/* 4C/E: navegação dos pilares da modalidade (CTA conferidor = <a href>, D21). */}
            <ModalitySubnav
              slug={lottery.slug}
              name={lottery.name}
              activePath={`/${lottery.slug}`}
            />
          </div>

          {/* 5A (docs/19 §3.3 cenário A): cota top-carousel-1 INATIVA — com
              adsEnabled=false (Fase 04) é null (0 nós no HTML); em modo debug
              de teste rende a reserva pontilhada para CLS/a11y no E2E. Fora
              do fluxo de leitura (após o bloco editorial/subnav). */}
          <div className="mt-8 flex justify-center">
            <AdSlot
              quotaId="top-carousel-1"
              placement="main-carousel"
              campaign={null}
              {...debugProps}
            />
          </div>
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

      {/* 5A: laterais de debug (revisão adm-design) — 160px SÓ em >= 1280px
          (docs/18 §8.2: o mesmo HTML vale para todos os viewports); com
          adsEnabled=false + debug off é null (0 nós). */}
      <div className="hidden xl:block">
        <AdSlot quotaId="left-rail-1" placement="left-rail" campaign={null} {...debugProps} />
        <AdSlot quotaId="right-rail-1" placement="right-rail" campaign={null} {...debugProps} />
      </div>
    </Container>
  );
}
