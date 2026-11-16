import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'success' | 'lottery-mega-sena' | 'accent';

/**
 * Badge (docs/03 §2): pequeno rótulo de estado. Cores via tokens AA.
 * `themeToken` cria o escopo `.theme-<slug>` no próprio badge para o tom
 * 'accent' (docs/15 §8.4 item 2: páginas genéricas sem Mega fixa).
 */
export function Badge({
  tone = 'neutral',
  themeToken = 'mega-sena',
  children,
}: {
  tone?: BadgeTone;
  themeToken?: string;
  children: ReactNode;
}) {
  const styles: Record<BadgeTone, string> = {
    neutral: 'bg-surface-muted text-text-muted border-border',
    success: 'bg-success/10 text-success border-success/40',
    'lottery-mega-sena': 'bg-action text-on-action border-transparent',
    // O acento vem do `.theme-<slug>` do ancestral (ou de `themeToken`).
    accent: 'bg-accent text-accent-ink border-transparent',
  };
  return (
    <span
      className={`volante-theme theme-${themeToken} inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[tone]}`}
    >
      {children}
    </span>
  );
}
