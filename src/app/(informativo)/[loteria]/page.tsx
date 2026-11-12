import { notFound } from 'next/navigation';

/**
 * Último concurso da modalidade (ISR, D24: 120 s).
 * C0: nenhuma modalidade está habilitada ainda (o registry chega na etapa 2),
 * então toda modalidade responde 404. Nenhum dado de loteria é exibido.
 */
export const dynamicParams = true;
export const revalidate = 120;

export function generateStaticParams() {
  return [];
}

export default function LoteriaPage() {
  notFound();
}
