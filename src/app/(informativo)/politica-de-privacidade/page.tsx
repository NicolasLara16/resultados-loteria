import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';

export const metadata: Metadata = { title: 'Política de Privacidade' };

/** Página institucional em branco (C0): o layout fornece o <main> principal. */
export default function PoliticaDePrivacidadePage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Política de Privacidade</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        A conferência roda no seu navegador e nenhuma aposta é enviada ou armazenada. Em construção.
      </p>
    </Container>
  );
}
