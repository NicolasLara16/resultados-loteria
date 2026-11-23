import type { Metadata, ResolvingMetadata } from 'next';
import { notFound } from 'next/navigation';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/layout/Container';
import { ContestNav } from '@/components/lottery/ContestNav';
import { DrawNumbers } from '@/components/lottery/DrawNumbers';
import { FallbackWarning } from '@/components/lottery/FallbackWarning';
import { PrizeTable } from '@/components/lottery/PrizeTable';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus } from '@/components/lottery/UpdateStatus';
import { formatDateBR } from '@/components/lottery/format';
import { toNextMetadata } from '@/components/lottery/metadata-next';

import { getLottery } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { JsonLd } from '@/lib/seo/json-ld';
import { breadcrumbJsonLd, webPageJsonLd } from '@/lib/seo/jsonld';
import { contestMetadata, unavailableMetadata } from '@/lib/seo/metadata';
import { absoluteUrl, getSiteUrl, SITE_NAME } from '@/lib/seo/site';
import { ModalitySubnav } from '@/components/lottery/ModalitySubnav';
import { editorialCopy, isEditorialPublished } from '@/components/lottery/editorial-registry';
import { renderizarPagina } from '@/components/lottery/editorial-render';

export const revalidate = 600; // D24 (concurso pode mudar de parcial → completo)
export const dynamicParams = true;

interface PageProps {
  params: Promise<{ loteria: string; numero: string }>;
}

export async function generateMetadata(
  { params }: PageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { loteria, numero } = await params;
  const lottery = getLottery(loteria);
  if (!lottery || !/^[1-9][0-9]{0,5}$/.test(numero)) {
    return { title: 'Página não encontrada' };
  }
  const contest = Number(numero);
  const estado = await getDrawService().getByNumber(lottery.id, contest);
  // Etapa D (docs/18 §1.2/§8.1): `parcial` → noindex (D28); `unavailable` →
  // 200 noindex (nunca 404); ok/stale → index com os dados REAIS do draw.
  if (estado.state === 'not-found') {
    return { title: 'Página não encontrada' };
  }
  const images = (await parent).openGraph?.images;
  if (estado.state === 'unavailable') {
    return toNextMetadata(
      unavailableMetadata(lottery, `/${lottery.slug}/concurso/${contest}`),
      images,
    );
  }
  return toNextMetadata(contestMetadata(lottery, estado.data), images);
}

export function generateStaticParams() {
  // docs/17 §2.5 (C6): NENHUM concurso é pré-renderizado no build — sem
  // volume de dados o build nasceria `unavailable`. `dynamicParams = true`
  // gera a página na primeira requisição em runtime, com o volume real.
  return [];
}

/**
 * Página perene do concurso (docs/10 §2, Tela 3): imutável após homologação.
 * `not-found` → 404 real; `unavailable` → 200 noindex (P10).
 * JSON-LD (D59): BreadcrumbList (IGUAL à trilha visível) + WebPage — NENHUM
 * Event (diretriz do Google) e nenhum Dataset (D59/D63).
 */
export default async function ConcursoPage({ params }: PageProps) {
  const { loteria, numero } = await params;
  const lottery = getLottery(loteria);
  if (!lottery || !/^[1-9][0-9]{0,5}$/.test(numero)) notFound();

  const contest = Number(numero);
  const service = getDrawService();
  const estado = await service.getByNumber(lottery.id, contest);
  if (estado.state === 'not-found') notFound();

  // Status por modalidade (docs/17 §2.4): leitura tolerante, nunca lança.
  const status = await service.getStatus(lottery.id);

  // JSON-LD só com SITE_URL (URL absoluta obrigatória, D62); o conteúdo vem
  // do MESMO builder do metadata (mesma canonical/description, S1–S3).
  const base = getSiteUrl();
  const comDado = estado.state === 'ok' || estado.state === 'stale';
  const seo = comDado ? contestMetadata(lottery, estado.data) : null;
  // 4C/E: bloco contextual do concurso (D65; copy do concurso é publicada).
  const editorial = seo !== null ? editorialCopy(lottery.id) : undefined;
  const editorialSecoes =
    editorial !== undefined && isEditorialPublished(lottery.id, 'concurso')
      ? renderizarPagina(editorial, 'concurso', lottery.rules!)
      : null;
  const nosJsonLd =
    base === '' || seo === null
      ? null
      : [
          breadcrumbJsonLd([
            { name: 'Início', url: absoluteUrl('/') },
            { name: lottery.name, url: absoluteUrl(`/${lottery.slug}`) },
            {
              name: `Concurso ${contest}`,
              url: absoluteUrl(`/${lottery.slug}/concurso/${contest}`),
            },
          ]),
          webPageJsonLd({
            name: `${lottery.name} · concurso ${contest}`,
            url: seo.canonical,
            description: seo.description,
            site: { name: SITE_NAME, url: base },
          }),
        ];

  return (
    <Container className="py-8 sm:py-12">
      {nosJsonLd !== null && <JsonLd node={nosJsonLd} />}
      <nav aria-label="Trilha de navegação" className="text-sm text-text-muted">
        {/* D21: breadcrumbs usam <a href> nativo (podem aparecer em 404/entre
            classes); a regra no-html-link-for-pages é dispensada aqui.
            docs/18 §1.6: os itens são OS MESMOS do BreadcrumbList acima. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: navegação de documento completo */}
        <a href="/" className="underline-offset-2 hover:underline">
          Início
        </a>{' '}
        /{' '}
        <a href={`/${lottery.slug}`} className="underline-offset-2 hover:underline">
          {lottery.name}
        </a>{' '}
        / <span aria-current="page">Concurso {contest}</span>
      </nav>

      {estado.state === 'unavailable' ? (
        <div className="mt-6">
          <UnavailableNotice reason={estado.reason} />
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold sm:text-3xl">
              {lottery.name} · concurso {estado.data.contest}
            </h1>
            {estado.data.status === 'parcial' && (
              <Badge tone="accent" themeToken={lottery.slug}>
                Rateio em apuração
              </Badge>
            )}
            {estado.data.accumulated && (
              <Badge tone="accent" themeToken={lottery.slug}>
                ACUMULOU
              </Badge>
            )}
          </div>
          {/* docs/19 §1.3 item 1 (ajuste adm-design): barra compacta ABAIXO
              do h1 + breadcrumb (nunca acima do título). */}
          <div className="mt-3">
            <UpdateStatus
              status={status}
              dataState={estado.state}
              reason={estado.state === 'stale' ? estado.reason : null}
              expectedContest={estado.state === 'stale' ? estado.expectedContest : null}
              carimboFallback={estado.snapshot.checkedAt || estado.data.source.fetchedAt}
              themeToken={lottery.slug}
            />
          </div>
          <p className="mt-1 text-sm text-text-muted">
            Sorteado em {formatDateBR(estado.data.drawDate)}
            {estado.data.location &&
              ` · ${[estado.data.location.city, estado.data.location.place].filter(Boolean).join(' — ')}`}
          </p>

          <Card className="mt-6">
            <h2 className="text-lg font-semibold">Dezenas sorteadas</h2>
            <div className="mt-3">
              <DrawNumbers
                numbers={estado.data.numbers}
                drawOrder={estado.data.drawOrder}
                size="lg"
                themeToken={lottery.slug}
              />
            </div>
          </Card>

          <Card className="mt-4">
            <h2 className="text-lg font-semibold">Premiação oficial</h2>
            {estado.data.status === 'parcial' ? (
              <p className="mt-2 text-sm text-text-muted">
                Rateio em apuração pela CAIXA: os valores oficiais serão exibidos após a
                homologação. As dezenas acima já são as sorteadas.
              </p>
            ) : (
              <div className="mt-3">
                <PrizeTable
                  prizes={estado.data.prizes}
                  accumulated={estado.data.accumulated}
                  status={estado.data.status}
                  themeToken={lottery.slug}
                />
              </div>
            )}
          </Card>

          {estado.data.winnerLocations && estado.data.winnerLocations.length > 0 && (
            <Card className="mt-4">
              <h2 className="text-lg font-semibold">Ganhadores por cidade</h2>
              <ul className="mt-2 space-y-1 text-sm text-text-muted">
                {estado.data.winnerLocations.map((loc) => (
                  <li key={`${loc.city}-${loc.uf}`}>
                    {loc.city}/{loc.uf}: {loc.winners}{' '}
                    {loc.winners === 1 ? 'ganhador' : 'ganhadores'}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="mt-4">
            <FallbackWarning source={estado.data.source} />
          </div>

          {/* 4C/E (docs/19 §2.3 item 2): bloco contextual da modalidade nos
              concursos (published via D65; ~120–180 palavras da copy 4B). */}
          {seo !== null && editorialSecoes !== null && editorialSecoes.secoes[0] && (
            <article className="mt-8 max-w-3xl">
              <h2 className="text-lg font-semibold">{editorialSecoes.secoes[0].titulo}</h2>
              <div className="mt-2 space-y-3">
                {editorialSecoes.secoes[0].blocos
                  .filter((b) => b.tipo === 'paragrafo')
                  .slice(0, 3)
                  .map((b, bi) =>
                    b.tipo === 'paragrafo' ? (
                      <p key={bi} className="text-sm leading-relaxed text-text">
                        {b.texto}
                      </p>
                    ) : null,
                  )}
              </div>
            </article>
          )}

          {/* 4C/E: navegação dos pilares da modalidade (CTA conferidor = <a href>, D21). */}
          <div className="mt-8 border-t border-border pt-6">
            <ModalitySubnav
              slug={lottery.slug}
              name={lottery.name}
              activePath={`/${lottery.slug}/concurso/${contest}`}
            />
          </div>

          {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
          <p className="mt-6">
            <a href={`/${lottery.slug}/conferir?concurso=${estado.data.contest}`}>
              Conferir minha aposta neste concurso
            </a>
          </p>

          <div className="mt-4">
            <ContestNav
              currentContest={estado.data.contest}
              firstContest={estado.snapshot.firstContest}
              lastContest={estado.snapshot.lastContest}
              baseUrl={`/${lottery.slug}/concurso`}
            />
          </div>
        </>
      )}
    </Container>
  );
}
