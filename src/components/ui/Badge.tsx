import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'lottery-mega-sena' | 'accent';

export type { BadgeTone };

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
    // UpdateStatus "Em dia" (docs/19 §1.3): SÓLIDO (bg-success text-on-success,
    // 5,0:1 claro / ~9,9:1 escuro) — o par bg-success/10 + text-success fica em
    // ~4,3:1 sobre o papel do modo claro e REPROVA o axe (WCAG 1.4.3).
    success: 'bg-success text-on-success border-transparent',
    // UpdateStatus (docs/19 §1.3): selo "Fonte indisponível" — warning AA no
    // claro (~5,8:1) e no escuro (~9,7:1), docs/19 §1.3 item 3.
    warning: 'bg-warning/10 text-warning border-warning/40',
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
