import { Container } from '@/components/layout/Container';

/** 404 dentro de (ferramentas): estado limpo, sem aposta (D21: no-store). */
export default function FerramentasNotFound() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="mt-2 text-text-muted">
        Não há conferidor para esta modalidade. Nenhuma aposta foi processada ou armazenada.
      </p>
      {/* D21: volta ao informativo sempre por documento completo, nunca next/link. */}
      <a href="/" className="mt-4 inline-flex min-h-11 items-center underline">
        Ir para o início
      </a>
    </Container>
  );
}
