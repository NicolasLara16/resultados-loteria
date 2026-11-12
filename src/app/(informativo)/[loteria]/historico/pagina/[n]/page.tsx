import { notFound } from 'next/navigation';

/**
 * Histórico, páginas 2+ (ISR, D24: 3600 s).
 * C0: nenhuma modalidade está habilitada ainda (o registry chega na etapa 2),
 * então toda modalidade responde 404. Nenhum dado de loteria é exibido.
 */
export const dynamicParams = true;
export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

export default function HistoricoPaginaPage() {
  notFound();
}
