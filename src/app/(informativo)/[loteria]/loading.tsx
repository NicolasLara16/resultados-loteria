/**
 * Estado "Carregando" do segmento [loteria] (docs/15 §5 estado 1, UX-8 /
 * MV2-12): skeleton PROPORCIONAL ao card real (título, status, dezenas e
 * rateio) para CLS ≈ 0 na transição — sem salto de layout (evidência do
 * adm-design: o skeleton genérico h-64 era seguido de um salto grande).
 * Server-safe; `aria-busy` sinaliza o carregamento para leitores de tela.
 */
export default function LoteriaLoading() {
  return (
    <div aria-busy="true" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="h-8 w-64 animate-pulse rounded-lg bg-surface-muted" />
      <div className="mt-3 h-7 w-52 animate-pulse rounded-lg bg-surface-muted" />
      <div className="mt-6 rounded-2xl border border-border bg-surface p-4">
        <div className="h-7 w-44 animate-pulse rounded-lg bg-surface-muted" />
        {/* Dezenas sorteadas: 12 bolinhas de exemplo (tamanho real). */}
        <div className="mt-4 flex flex-wrap gap-2">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="h-9 w-9 animate-pulse rounded-full bg-surface-muted" />
          ))}
        </div>
        {/* Rateio: 7 linhas (o máximo real de faixas — Lotomania, D46). */}
        <div className="mt-6 space-y-2">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="h-5 w-full max-w-xl animate-pulse rounded bg-surface-muted" />
          ))}
        </div>
      </div>
    </div>
  );
}
