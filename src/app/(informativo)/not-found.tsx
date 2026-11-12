import { Container } from '@/components/layout/Container';

/** 404 dentro de (informativo). */
export default function InformativoNotFound() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <p className="mt-2 text-text-muted">O endereço acessado não existe neste portal.</p>
      {/* D21: navegação entre root layouts é sempre documento completo. */}
      <a href="/" className="mt-4 inline-flex min-h-11 items-center underline">
        Ir para o início
      </a>
    </Container>
  );
}
