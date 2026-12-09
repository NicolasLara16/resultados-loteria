import type { ReactNode } from 'react';

/**
 * Shell responsivo de 3 colunas para as cotas de anúncio (Etapa 5A; docs/19
 * §3.2/§8.2). Com `adsEnabled = false` (Fase 04, D66) renderiza SOMENTE o
 * conteúdo em coluna padrão — sem áreas mortas, sem reservas, CLS = 0.
 * Com anúncios ativos (fase futura), as laterais 160px aparecem só em
 * `>= 1280px` via CSS (`hidden xl:block` — docs/18 §8.2: o servidor não
 * conhece viewport, o mesmo HTML vale para todos e não há `Vary` novo).
 */
export function AdsShell({
  adsEnabled,
  esquerda = null,
  direita = null,
  children,
}: {
  adsEnabled: boolean;
  esquerda?: ReactNode;
  direita?: ReactNode;
  children: ReactNode;
}) {
  if (!adsEnabled) {
    return <>{children}</>;
  }
  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 sm:px-6 xl:grid xl:grid-cols-[160px_minmax(0,1fr)_160px] xl:gap-6">
      <aside className="hidden xl:block" aria-label="Publicidade lateral">
        {esquerda}
      </aside>
      <div className="min-w-0">{children}</div>
      <aside className="hidden xl:block" aria-label="Publicidade lateral">
        {direita}
      </aside>
    </div>
  );
}
