import type { Metadata } from 'next';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { Card } from '@/components/ui/Card';
import { getLottery } from '@/lotteries/core/registry';

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };
  return { title: `Conferir apostas da ${lottery.name}` };
}

/**
 * Conferidor de uma modalidade (D21): dinâmico, CSP com nonce, sem terceiros.
 * C0: página em branco com o selo de zona segura — o conferidor funcional
 * (client component) chega nas próximas etapas; nenhum dado de loteria.
 */
export default async function ConferirLoteriaPage({ params }: PageProps) {
  await connection();
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) notFound();

  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Conferir apostas da {lottery.name}</h1>
      <Card className="mt-6">
        {/* Selo de zona segura (docs/02 §4.4, item 3). */}
        <p className="text-sm">
          <strong>Zona segura e privada:</strong> esta ferramenta operará 100% no seu navegador.
          Nenhuma aposta é transmitida, gravada ou rastreada, e esta rota é livre de anúncios e
          telemetria.
        </p>
      </Card>
      <p className="mt-4 text-text-muted">
        Em construção: o conferidor interativo chega nas próximas etapas. Nenhum resultado é exibido
        até ser validado na fonte oficial.
      </p>
      <p className="mt-6">
        {/* D21: volta ao informativo sempre por documento completo, nunca next/link. */}
        <a href={`/${lottery.slug}`} className="underline">
          Voltar para {lottery.name}
        </a>
      </p>
    </Container>
  );
}
