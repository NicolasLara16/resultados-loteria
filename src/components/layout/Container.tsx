import type { ReactNode } from 'react';

/**
 * Container padrão (docs/03 §2): largura máxima, padding lateral responsivo.
 * Server-safe (sem estado).
 */
export function Container({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`mx-auto w-full max-w-6xl px-4 sm:px-6 ${className}`}>{children}</div>;
}
