'use client';

/**
 * Erro na RAIZ do app (Fase 05 onda 2, docs/32 — item 404/500): sem esta
 * fronteira, um erro em rotas sem error.tsx próprio (home, institucionais)
 * cai na página de erro padrão do Next, sem marca e sem ação. Mesmo padrão
 * do error.tsx de [loteria] (docs/15 §5): mensagem amigável, nada fabricado.
 * MV2-12: SEM <main> duplicado — o root layout do segmento fornece o <main>.
 */
export default function RaizError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-2xl font-bold">Algo deu errado</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Ocorreu uma falha inesperada. Tente recarregar a página; se persistir, volte em alguns
        minutos.
      </p>
      <button
        type="button"
        onClick={() => {
          reset();
          window.location.reload();
        }}
        className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-action px-4 py-2 text-sm font-semibold text-on-action"
      >
        Recarregar
      </button>
    </div>
  );
}
