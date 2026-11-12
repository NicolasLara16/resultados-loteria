/**
 * Skeleton de carregamento das rotas por modalidade (docs/10 §4: estados de
 * UI). Sem números nem dados — apenas placeholders neutros, sem CLS (blocos
 * com altura reservada).
 */
export default function LoteriaLoading() {
  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12"
      aria-busy="true"
      aria-live="polite"
    >
      <p className="sr-only">Carregando resultados…</p>
      <div className="h-8 w-64 animate-pulse rounded-lg bg-surface-muted" />
      <div className="mt-6 h-64 animate-pulse rounded-card border border-border bg-surface" />
    </div>
  );
}
