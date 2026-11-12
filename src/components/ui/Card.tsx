import type { ReactNode } from 'react';

/**
 * Card (docs/02 §4.4, item 2): superfície elevada com raio e borda dos tokens.
 */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-card border border-border bg-surface p-4 shadow-sm sm:p-6 ${className}`}
    >
      {children}
    </div>
  );
}
