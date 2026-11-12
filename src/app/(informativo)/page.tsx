import type { Metadata } from 'next';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Container } from '@/components/layout/Container';
import { JsonLd } from '@/components/lottery/JsonLd';
import { organizationJsonLd, websiteJsonLd } from '@/components/lottery/structured-data';

import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';

export const revalidate = 120; // D24

export const metadata: Metadata = {
  title: 'Portal de Loterias',
  description:
    'Resultados e conferência de apostas das loterias CAIXA, gratuito e sem cadastro: a conferência roda 100% no seu navegador.',
};

const BASE_URL = process.env.SITE_URL ?? '';

/**
 * Home (docs/10 §2, Tela 1): resumo por modalidade habilitada, com os 4
 * estados de DataState (ok, stale, parcial via draw.status, unavailable).
 * CTAs para o conferidor são <a href> nativos (D21: documento completo).
 */
export default async function HomePage() {
  const service = getDrawService();
  const modalidades = listEnabled();
  const ultimos = await Promise.all(
    modalidades.map(async (modulo) => ({ modulo, estado: await service.getLatest(modulo.id) })),
  );

  return (
    <Container className="py-8 sm:py-12">
      <JsonLd data={[websiteJsonLd(BASE_URL), organizationJsonLd(BASE_URL)]} />
      <h1 className="text-2xl font-bold sm:text-3xl">Portal de Loterias</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Resultados e conferência de apostas das loterias CAIXA, gratuito e sem cadastro. A
        conferência roda 100% no seu navegador, sem enviar ou armazenar apostas.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
        <Button href="/conferir">Conferir apostas</Button>
        <Button href="/mega-sena/conferir" variant="secondary">
          Conferir Mega-Sena
        </Button>
      </div>

      <section aria-label="Últimos resultados" className="mt-8">
        <h2 className="text-lg font-semibold">Últimos resultados</h2>
        <div className="mt-4 space-y-4">
          {ultimos.map(({ modulo, estado }) => (
            <Card key={modulo.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">
                  <a href={`/${modulo.slug}`} className="underline-offset-2 hover:underline">
                    {modulo.name}
                  </a>
                </h3>
                {estado.state === 'ok' && estado.data.status === 'parcial' && (
                  <Badge tone="neutral">Rateio em apuração</Badge>
                )}
              </div>
              {estado.state === 'ok' && (
                <p className="mt-2 text-sm text-text-muted">
                  Último concurso disponível: {estado.data.contest} ·{' '}
                  {estado.data.drawDate.split('-').reverse().join('/')}
                </p>
              )}
              {estado.state === 'stale' && (
                <p className="mt-2 text-sm text-warning">
                  Atualização pendente — último resultado de{' '}
                  {estado.data.drawDate.split('-').reverse().join('/')} (confirme no canal oficial).
                </p>
              )}
              {estado.state === 'unavailable' && (
                <p className="mt-2 text-sm text-text-muted">
                  Resultados indisponíveis temporariamente para esta modalidade.
                </p>
              )}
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
