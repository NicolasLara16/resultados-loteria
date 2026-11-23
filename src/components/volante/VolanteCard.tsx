import type { ReactNode } from 'react';

/**
 * Slip de papel do volante (protótipo .slip + docs/11 §2.1 + parecer B4):
 * fundo pergaminho, borda 2px NA COR da modalidade (tokens via .theme-<slug>,
 * CSP-safe — nada de style inline), picote tracejado interno, título na cor.
 * Server-safe.
 */
export function VolanteCard({
  name,
  resumo,
  themeToken,
  children,
}: {
  name: string;
  resumo: string;
  /** Sufixo do token de cor no tokens.css (ex.: 'mega-sena'). */
  themeToken: string;
  children: ReactNode;
}) {
  // docs/15 §8.2: p-3 no mobile para caber células >= 25px na grade 10-col
  // de 360px (com p-3.5 eram 23,4px — abaixo da WCAG 2.5.8).
  return (
    <div
      className={`volante-theme theme-${themeToken} relative rounded-2xl border-2 border-accent bg-paper p-2 md:p-4`}
    >
      {/* Picote (borda interna tracejada, protótipo .slip::before). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-1.5 rounded-xl border border-dashed border-paper-line"
      />
      {/* MV2-05 (docs/19 §6.4): sem o px-1 redundante no mobile — o ganho de
          área leva as células da grade 10-col a ~30px@360 / ~33px@390. */}
      <div className="relative md:px-1 md:pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          {/* h2 (não h3): vem logo após o h1 da página — heading-order (axe/
              Lighthouse a11y = 1, X3; revisão adm-eng 18/11). */}
          <h2 className="text-xl font-extrabold tracking-tight text-accent sm:text-2xl">{name}</h2>
          <small className="text-xs text-text-muted">{resumo}</small>
        </div>
        {children}
      </div>
    </div>
  );
}
