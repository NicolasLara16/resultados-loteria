'use client';

/**
 * Erro GLOBAL (Fase 05 onda 2, docs/32 — item 404/500): último recurso do
 * Next quando o próprio root layout falha — HTML completo próprio, sem
 * depender de nada do layout. Mesma mensagem factual do error.tsx da raiz;
 * sem telemetria, sem dado de erro enviado a lugar algum.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 text-text">
        <main>
          <h1 className="text-2xl font-bold">Algo deu errado</h1>
          <p className="mt-2 max-w-prose text-text-muted">
            Ocorreu uma falha inesperada. Tente recarregar a página; se persistir, volte em alguns
            minutos.
          </p>
          {/* D21: navegação por documento completo — o global-error renderiza
              <html> fora do layout, sem contexto de router (Link não é
              garantido aqui); por isso <a> nativo com desativação pontual e
              justificada da regra. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- global-error renderiza <html> fora do layout: sem contexto de router, a navegação é por documento completo (D21) */}
          <a href="/" className="mt-4 inline-flex min-h-11 items-center underline">
            Ir para o início
          </a>
          <button
            type="button"
            onClick={reset}
            className="mt-4 ml-2 inline-flex min-h-11 items-center rounded-xl bg-action px-4 py-2 text-sm font-semibold text-on-action"
          >
            Tentar de novo
          </button>
        </main>
      </body>
    </html>
  );
}
