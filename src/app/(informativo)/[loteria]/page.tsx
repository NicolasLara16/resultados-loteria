import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { getLottery } from '@/lotteries/core/registry';

/**
 * Último concurso da modalidade (ISR, D24: 120 s). No C0 mostra apenas uma
 * página em branco da modalidade habilitada — nenhum dado de loteria (real ou
 * fictício) é exibido; os dados chegam no C1 (docs/05).
 */
export const dynamicParams = true;
export const revalidate = 120;

export function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ loteria: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };
  return { title: `${lottery.name}` };
}

export default async function LoteriaPage({ params }: PageProps) {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) notFound();

  return (
    <Container className="py-8 sm:py-12">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">{lottery.name}</h1>
        <Badge tone="neutral">Em construção</Badge>
      </div>
      <p className="mt-2 max-w-prose text-text-muted">
        Resultados e histórico desta modalidade ainda não estão disponíveis. Nenhum resultado é
        exibido até ser validado na fonte oficial.
      </p>
      <div className="mt-6">
        <Card>
          <h2 className="text-lg font-semibold">Conferir apostas</h2>
          <p className="mt-2 text-text-muted">
            A conferência roda 100% no navegador, sem cadastro e sem armazenar apostas.
          </p>
          <div className="mt-4">
            <a href={`/${lottery.slug}/conferir`}>Conferir apostas da {lottery.name}</a>
          </div>
        </Card>
      </div>
    </Container>
  );
}
