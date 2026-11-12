import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'success' | 'lottery-mega-sena';

/**
 * Badge (docs/03 §2): pequeno rótulo de estado. Cores via tokens AA.
 */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  const styles: Record<BadgeTone, string> = {
    neutral: 'bg-surface-muted text-text-muted border-border',
    success: 'bg-success/10 text-success border-success/40',
    'lottery-mega-sena': 'bg-action text-on-action border-transparent',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[tone]}`}
    >
      {children}
    </span>
  );
}
