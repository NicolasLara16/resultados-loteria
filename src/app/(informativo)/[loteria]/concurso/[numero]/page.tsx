import { notFound } from 'next/navigation';

/**
 * Página de um concurso (ISR, D24: 600 s).
 * C0: nenhuma modalidade está habilitada ainda (o registry chega na etapa 2),
 * então toda modalidade responde 404. Nenhum dado de loteria é exibido.
 */
export const dynamicParams = true;
export const revalidate = 600;

export function generateStaticParams() {
  return [];
}

export default function ConcursoPage() {
  notFound();
}
