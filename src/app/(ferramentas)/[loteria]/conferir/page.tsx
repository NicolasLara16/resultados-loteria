import type { Metadata } from 'next';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { Card } from '@/components/ui/Card';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { BetBoard } from '@/components/confere/BetBoard';
import { GameSelector } from '@/components/volante/GameSelector';
import { VolanteBoard } from '@/components/volante/VolanteBoard';
import { VOLANTE_MODALIDADES } from '@/components/volante/config';
import { getLottery, listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';

interface PageProps {
  params: Promise<{ loteria: string }>;
  searchParams: Promise<{ concurso?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };
  return {
    title: `Conferir apostas da ${lottery.name} online grátis`,
    description: `Conferidor de apostas da ${lottery.name}: individual, 100% no navegador, sem cadastro e sem armazenar apostas. Indexado (D2).`,
    alternates: { canonical: `/${lottery.slug}/conferir` },
  };
}

/**
 * Conferidor individual da modalidade (docs/10 §2 Tela 5 + docs/11 N6).
 * Dinâmico com CSP nonce (D21/D4); o concurso chega no payload SSR e a aposta
 * NUNCA sai do navegador. `?concurso=N` é público (D3).
 *
 * Parecer B1: o seletor entre modalidades é feita de LINKS `<a href>` (não há
 * troca no cliente) e cada página recebe o concurso da PRÓPRIA modalidade.
 * Modalidades com `rules` (Fase C) usam o BetBoard; as demais usam o volante
 * estrutural (andaime N6) com conferência desabilitada até N2/N4.
 */
export default async function ConferirLoteriaPage({ params, searchParams }: PageProps) {
  await connection();
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) notFound();

  const volanteConfig = VOLANTE_MODALIDADES.find((m) => m.slug === lottery.slug);
  const rules = lottery.rules;
  const { concurso } = await searchParams;

  // Dados: só são buscados quando a modalidade tem regras (conferência real).
  type EstadoDraw = Awaited<ReturnType<ReturnType<typeof getDrawService>['getLatest']>>;
  let drawState: EstadoDraw | null = null;
  if (rules) {
    const service = getDrawService();
    drawState =
      concurso && /^[1-9][0-9]{0,5}$/.test(concurso)
        ? await service.getByNumber(lottery.id, Number(concurso))
        : await service.getLatest(lottery.id);
  }

  const titulo = `Conferir apostas da ${lottery.name}`;

  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">{titulo}</h1>

      <div className="mt-6">
        <GameSelector
          modalidades={VOLANTE_MODALIDADES}
          activeSlug={lottery.slug}
          enabledSlugs={listEnabled().map((m) => m.slug)}
        />
      </div>

      <Card className="mt-6">
        {/* Selo de zona segura (docs/02 §4.4, item 3). */}
        <p className="text-sm">
          <strong>Zona segura e privada:</strong> esta ferramenta opera 100% no seu navegador.
          Nenhuma aposta é transmitida, gravada ou rastreada, e esta rota é livre de anúncios e
          telemetria.
        </p>
      </Card>

      {rules && drawState?.state === 'unavailable' && (
        <div className="mt-6 space-y-4">
          <UnavailableNotice reason={drawState.reason} />
          {/* docs/10 §4.1 item 3: indisponível → volante desabilitado. */}
          <p className="text-sm text-text-muted">
            O volante fica desabilitado enquanto não houver resultado íntegro para conferir.
          </p>
        </div>
      )}

      {rules && (drawState?.state === 'ok' || drawState?.state === 'stale') && (
        <div className="mt-6">
          <BetBoard lotteryId={lottery.id} draw={drawState.data} contest={drawState.data.contest} />
        </div>
      )}

      {!rules && volanteConfig && (
        <div className="mt-6">
          <VolanteBoard config={volanteConfig} />
        </div>
      )}
    </Container>
  );
}
