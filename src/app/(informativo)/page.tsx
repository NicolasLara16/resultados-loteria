import type { Metadata } from 'next';

import { Card } from '@/components/ui/Card';
import { Container } from '@/components/layout/Container';
import { Button } from '@/components/ui/Button';

export const metadata: Metadata = {
  title: 'Portal de Loterias',
};

/**
 * Home (C0): página em branco, sem nenhum dado de loteria (real ou fictício).
 * CTAs para o conferidor são <a href> nativos: cruzam root layout, então a
 * navegação é sempre documento completo (D21).
 */
export default function HomePage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Portal de Loterias</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Resultados e conferência de apostas das loterias CAIXA, gratuito e sem cadastro. A
        conferência roda 100% no seu navegador. Em construção.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
        <Button href="/conferir">Conferir apostas</Button>
        <Button href="/mega-sena/conferir" variant="secondary">
          Conferir Mega-Sena
        </Button>
      </div>
      <div className="mt-8">
        <Card>
          <h2 className="text-lg font-semibold">O que este portal promete</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-text-muted">
            <li>Sem cadastro e sem armazenar apostas.</li>
            <li>Conferência calculada apenas no seu navegador.</li>
            <li>A rota de conferência é livre de anúncios e rastreadores.</li>
          </ul>
        </Card>
      </div>
    </Container>
  );
}
