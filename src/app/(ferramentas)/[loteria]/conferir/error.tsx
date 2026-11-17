'use client';

/**
 * Estado "Erro" (docs/15 §5): falha de I/O ou exceção de renderização no
 * conferidor. A aposta em memória já foi descartada pelo recarregamento;
 * nenhum número é inventado e a ação de recarregar preserva o isolamento D21
 * (documento completo, sem next/link).
 */
export default function ConferirError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    // MV2-12: SEM <main> duplicado — o layout de (ferramentas) fornece o main.
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-2xl font-bold">Não foi possível abrir o conferidor</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Ocorreu um erro ao carregar esta ferramenta. Sua aposta não foi enviada nem armazenada.
        Tente novamente.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => {
            reset();
            window.location.reload();
          }}
          className="inline-flex min-h-11 items-center rounded-xl bg-action px-4 py-2 text-sm font-semibold text-on-action"
        >
          Recarregar
        </button>
        {/* D21: documento completo, nunca next/link. */}
        <a href="/" className="inline-flex min-h-11 items-center px-4 py-2 text-sm underline">
          Voltar ao início
        </a>
      </div>
    </div>
  );
}
