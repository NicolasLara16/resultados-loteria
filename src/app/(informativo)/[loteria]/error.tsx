'use client';

/**
 * Estado "Erro" das páginas informativas (docs/15 §5): mensagem amigável sem
 * jargão e ação de recarregar. Nenhum resultado é fabricado (P2).
 */
export default function LoteriaError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    // MV2-12 (docs/19 §6.4): SEM <main> duplicado — o root layout do segmento
    // já fornece o <main id="conteudo">; este bloco é o conteúdo dele.
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-2xl font-bold">Não foi possível carregar os resultados</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Houve uma falha temporária. Nenhum número foi inventado: tente recarregar a página.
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
