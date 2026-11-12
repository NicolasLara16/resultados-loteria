import type { Metadata } from 'next';
import { connection } from 'next/server';

import { Container } from '@/components/layout/Container';
import { Card } from '@/components/ui/Card';

export const metadata: Metadata = {
  title: 'Conferir apostas',
  description:
    'Conferidor gratuito de apostas das loterias CAIXA: individual, 100% no navegador, sem cadastro e sem armazenar apostas.',
  alternates: { canonical: '/conferir' },
};

/**
 * Seleção de modalidade (D21). Renderização dinâmica obrigatória: a CSP com
 * nonce precisa de uma resposta por requisição. Página em branco no C0.
 */
export default async function ConferirPage() {
  await connection();
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Conferir apostas</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Escolha uma modalidade pelo menu. Em construção: nenhum resultado é exibido até ser validado
        na fonte oficial.
      </p>
      <div className="mt-6">
        <Card>
          <p className="text-sm text-text-muted">
            Modalidades habilitadas na navegação:{' '}
            {/* D21: volta ao informativo sempre por documento completo, nunca next/link. */}
            <a href="/mega-sena" className="underline">
              Mega-Sena
            </a>
          </p>
        </Card>
      </div>
    </Container>
  );
}
