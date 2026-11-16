/**
 * Skeleton do conferidor (docs/15 §5, estado "Carregando"): altura reservada
 * com a geometria do volante (10 colunas) para evitar CLS; nenhum número
 * simulado aparece — só placeholders neutros e aria-busy.
 */
export default function ConferirLoading() {
  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12"
      aria-busy="true"
      aria-live="polite"
    >
      <p className="sr-only">Carregando o volante…</p>
      <div className="h-9 w-72 animate-pulse rounded-lg bg-surface-muted" />
      <div className="mt-6 h-24 animate-pulse rounded-card border border-border bg-surface" />
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)]">
        <div className="rounded-2xl border border-border bg-paper p-3 sm:p-4">
          <div className="h-7 w-48 animate-pulse rounded bg-surface-muted" />
          <div className="mt-4 grid grid-cols-10 gap-1 sm:gap-1.5" aria-hidden="true">
            {Array.from({ length: 80 }, (_, i) => (
              <div key={i} className="aspect-square min-h-6 rounded-full bg-surface-muted/70" />
            ))}
          </div>
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
      </div>
    </div>
  );
}
