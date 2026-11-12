/**
 * Skip link (docs/03 §6): primeiro elemento focável, leva ao conteúdo principal.
 * Invisível até receber foco por teclado.
 */
export function SkipLink() {
  return (
    <a
      href="#conteudo"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-text focus:shadow-md focus:outline-2 focus:outline-focus"
    >
      Pular para o conteúdo
    </a>
  );
}
