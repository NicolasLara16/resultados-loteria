import type { Metadata } from 'next';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Container } from '@/components/layout/Container';
import { DrawNumbers } from '@/components/lottery/DrawNumbers';

import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus } from '@/components/lottery/UpdateStatus';
import { listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { JsonLd } from '@/lib/seo/json-ld';
import { organizationJsonLd, websiteJsonLd } from '@/lib/seo/jsonld';
import { absoluteUrl, getSiteUrl, SITE_NAME } from '@/lib/seo/site';

export const revalidate = 60; // docs/17 §2.5 (era 120, D24)

const DESCRICAO_HOME =
  'Resultados e conferência de apostas das loterias CAIXA, gratuito e sem cadastro: a conferência roda 100% no seu navegador.';

export const metadata: Metadata = {
  title: 'Portal de Loterias',
  description: DESCRICAO_HOME,
  alternates: { canonical: absoluteUrl('/') },
  openGraph: {
    title: 'Portal de Loterias',
    description: DESCRICAO_HOME,
    url: absoluteUrl('/'),
    siteName: SITE_NAME,
    locale: 'pt_BR',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Portal de Loterias',
    description: DESCRICAO_HOME,
  },
};

const BASE_URL = getSiteUrl(); // D62: fonte única; '' fora de produção

/**
 * Home (docs/10 §2 Tela 1 / docs/15 §8.4 item 3): vitrine de TODAS as
 * modalidades habilitadas (`listEnabled()`), cada uma com seu último concurso,
 * estado (ok/stale/parcial/unavailable) e CTA `<a href="/<slug>/conferir">`
 * nativo (D21). Nenhum CTA exclusivo da Mega-Sena fica hardcoded.
 */
export default async function HomePage() {
  const service = getDrawService();
  const modalidades = listEnabled();
  const ultimos = await Promise.all(
    modalidades.map(async (modulo) => ({
      modulo,
      estado: await service.getLatest(modulo.id),
      // Isolamento (docs/17 §3.2): a leitura do status é tolerante e POR
      // modalidade — a falha de uma não afeta as outras (nunca lança).
      status: await service.getStatus(modulo.id),
    })),
  );

  return (
    <Container className="py-4 sm:py-10">
      {/* D59: WebSite + Organization — só com SITE_URL (URL absoluta é
          obrigatória no JSON-LD); E2E/dev sem SITE_URL não emite nada. */}
      {BASE_URL !== '' && (
        <JsonLd
          node={[
            websiteJsonLd({ siteName: SITE_NAME, url: BASE_URL }),
            organizationJsonLd({ siteName: SITE_NAME, url: BASE_URL }),
          ]}
        />
      )}
      <h1 className="text-2xl font-bold sm:text-3xl">Portal de Loterias</h1>
      {/* MV2-04 (docs/19 §6.4): subtítulo condensado para o 1º card subir. */}
      <p className="mt-1 max-w-prose text-sm text-text-muted">
        Resultados e conferência das loterias CAIXA, gratuito: a conferência roda 100% no seu
        navegador, sem enviar ou armazenar apostas.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
        <Button href="/conferir">Conferir apostas</Button>
      </div>

      <section aria-label="Últimos resultados" className="mt-6">
        <h2 className="text-lg font-semibold">Últimos resultados</h2>
        <p className="mt-1 text-xs text-text-muted sm:text-sm">
          Carimbos e datas no horário de Brasília.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {ultimos.map(({ modulo, estado, status }) => (
            <Card key={modulo.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* MV2-04: link de título >= 44×44 (alvo de toque). */}
                <h3 className="text-base font-semibold">
                  <a
                    href={`/${modulo.slug}`}
                    className="inline-flex min-h-11 items-center py-1 underline-offset-2 hover:underline"
                  >
                    {modulo.name}
                  </a>
                </h3>
                {estado.state === 'ok' && estado.data.status === 'parcial' && (
                  <Badge tone="accent" themeToken={modulo.slug}>
                    Rateio em apuração
                  </Badge>
                )}
              </div>

              {(estado.state === 'ok' || estado.state === 'stale') && (
                <>
                  <p className="mt-2 text-sm text-text-muted">
                    {estado.state === 'ok'
                      ? 'Último concurso disponível:'
                      : 'Último resultado datado:'}{' '}
                    {estado.data.contest} · {estado.data.drawDate.split('-').reverse().join('/')}
                  </p>
                  <div className="mt-3">
                    <DrawNumbers
                      numbers={estado.data.numbers}
                      drawOrder={estado.data.drawOrder}
                      size="sm"
                      themeToken={modulo.slug}
                    />
                  </div>
                </>
              )}
              {/* docs/19 §1.3 item 1: versão compacta do UpdateStatus dentro
                  do card (selo + "Atualizado em dd/mm às HH:MM"); o selo
                  carrega o estado — sem duplicar a frase do StaleBanner. */}
              <div className="mt-3">
                <UpdateStatus
                  status={status}
                  dataState={estado.state}
                  reason={estado.state === 'stale' ? estado.reason : null}
                  expectedContest={estado.state === 'stale' ? estado.expectedContest : null}
                  carimboFallback={
                    estado.state === 'ok' || estado.state === 'stale'
                      ? estado.snapshot.checkedAt || estado.data.source.fetchedAt
                      : null
                  }
                  compact
                  themeToken={modulo.slug}
                />
              </div>

              {/* D21: cruza root layout — documento completo, nunca next/link. */}
              <p className="mt-4">
                <a
                  href={`/${modulo.slug}/conferir`}
                  className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-text no-underline hover:bg-surface-muted"
                >
                  Conferir apostas da {modulo.name}
                </a>
              </p>
            </Card>
          ))}
        </div>
      </section>

      <section aria-label="Sobre a conferência" className="mt-8">
        <h2 className="text-lg font-semibold">O que este portal promete</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
          <li>Sem cadastro e sem armazenar apostas.</li>
          <li>Conferência calculada apenas no seu navegador.</li>
          <li>A rota de conferência é livre de anúncios e rastreadores.</li>
        </ul>
      </section>

      {ultimos.every(({ estado }) => estado.state === 'unavailable') && (
        <div className="mt-8">
          <UnavailableNotice reason="snapshot-missing" />
        </div>
      )}
    </Container>
  );
}
