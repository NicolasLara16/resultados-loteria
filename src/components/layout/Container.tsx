import type { ReactNode } from 'react';

/**
 * Container padrão (docs/03 §2): largura máxima, padding lateral responsivo.
 * Server-safe (sem estado).
 *
 * MV2-05 (docs/19 §6.4): `apertado` recupera ~12px por lado nas telas do
 * CONFERIDOR (`(ferramentas)`) — usado para a grade 10 colunas chegar a
 * ~30px/célula a 360px. O padding normal segue nas páginas informativas.
 */
export function Container({
  children,
  className = '',
  apertado = false,
}: {
  children: ReactNode;
  className?: string;
  apertado?: boolean;
}) {
  return (
    <div
      className={`mx-auto w-full max-w-6xl ${apertado ? 'px-2.5 sm:px-6' : 'px-4 sm:px-6'} ${className}`}
    >
      {children}
    </div>
  );
}
