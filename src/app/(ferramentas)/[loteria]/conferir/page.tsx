import type { Metadata } from 'next';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { Card } from '@/components/ui/Card';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { BetBoard } from '@/components/confere/BetBoard';
import { getLottery } from '@/lotteries/core/registry';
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
 * Conferidor individual da modalidade (docs/10 §2, Tela 5; Fase C).
 * Dinâmico com CSP nonce (D21/D4); o concurso chega no payload SSR e a aposta
 * NUNCA sai do navegador. `?concurso=N` é público (D3): só escolhe contra qual
 * concurso conferir — a aposta continua fora da URL.
 */
export default async function ConferirLoteriaPage({ params, searchParams }: PageProps) {
  await connection();
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) notFound();

  const rules = lottery.rules;
  const { concurso } = await searchParams;
  const service = getDrawService();

  let drawState: Awaited<ReturnType<typeof service.getLatest>>;
  if (concurso && /^[1-9][0-9]{0,5}$/.test(concurso)) {
    drawState = await service.getByNumber(lottery.id, Number(concurso));
  } else {
    drawState = await service.getLatest(lottery.id);
  }

  const titulo = `Conferir apostas da ${lottery.name}`;

  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">{titulo}</h1>

      <Card className="mt-6">
        {/* Selo de zona segura (docs/02 §4.4, item 3). */}
        <p className="text-sm">
          <strong>Zona segura e privada:</strong> esta ferramenta opera 100% no seu navegador.
          Nenhuma aposta é transmitida, gravada ou rastreada, e esta rota é livre de anúncios e
          telemetria.
        </p>
      </Card>

      {!rules && (
        <div className="mt-6">
          <Card>
            <p className="text-sm text-text-muted">
              O conferidor desta modalidade ainda não está disponível. Volte mais tarde.
            </p>
          </Card>
        </div>
      )}

      {rules && drawState.state === 'unavailable' && (
        <div className="mt-6 space-y-4">
          <UnavailableNotice reason={drawState.reason} />
          {/* docs/10 §4.1 item 3: indisponível → volante desabilitado. */}
          <p className="text-sm text-text-muted">
            O volante fica desabilitado enquanto não houver resultado íntegro para conferir.
          </p>
        </div>
      )}

      {rules && (drawState.state === 'ok' || drawState.state === 'stale') && (
        <div className="mt-6">
          <BetBoard lotteryId={lottery.id} draw={drawState.data} contest={drawState.data.contest} />
        </div>
      )}
    </Container>
  );
}
