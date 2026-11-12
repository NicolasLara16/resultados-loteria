import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';

export const metadata: Metadata = { title: 'Termos de Uso' };

/** Página institucional em branco (C0): o layout fornece o <main> principal. */
export default function TermosDeUsoPage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Termos de Uso</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Este portal não realiza apostas e não substitui a conferência em casa lotérica credenciada.
        Em construção.
      </p>
    </Container>
  );
}
