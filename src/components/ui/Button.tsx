import type { ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary';

/**
 * Botão (docs/03 §2). Server-safe: quando recebe `href`, renderiza <a> nativo
 * (alvo ≥ 44px, docs/02 §5.1). Para navegar ao conferidor, use <a> simples —
 * este componente não usa next/link (D21).
 */
export function Button({
  href,
  variant = 'primary',
  children,
}: {
  href?: string;
  variant?: ButtonVariant;
  children: ReactNode;
}) {
  const styles: Record<ButtonVariant, string> = {
    primary: 'bg-action text-on-action border-transparent hover:brightness-110',
    secondary: 'bg-surface text-text border-border hover:bg-surface-muted',
  };
  const classes = `inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${styles[variant]}`;

  if (href) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className={classes}>
      {children}
    </button>
  );
}
