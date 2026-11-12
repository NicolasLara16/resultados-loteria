import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';

export const metadata: Metadata = { title: 'Contato' };

/** Página institucional em branco (C0): o layout fornece o <main> principal. */
export default function ContatoPage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Contato</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Canal de sugestões e reportes. Em construção.
      </p>
    </Container>
  );
}
