import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';

export const metadata: Metadata = { title: 'Sobre' };

/** Página institucional em branco (C0): o layout fornece o <main> principal. */
export default function SobrePage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Sobre</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Portal independente de resultados e conferência de loterias CAIXA. Em construção.
      </p>
    </Container>
  );
}
