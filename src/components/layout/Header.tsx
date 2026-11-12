/**
 * Header compartilhado pelas duas classes de rota (docs/00 D21: componentes
 * visuais podem ser compartilhados por import, desde que sem script de
 * terceiro). Todos os links são <a href> nativos: navegar entre o informativo
 * e as ferramentas é sempre documento completo, nunca transição cliente.
 */
export function Header() {
  return (
    <header className="border-b border-border bg-surface">
      <nav aria-label="Navegação principal" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <ul className="flex min-h-14 flex-wrap items-center gap-x-6 gap-y-2 py-2">
          <li className="mr-auto">
            {/* D21: Header é compartilhado com (ferramentas), onde next/link é proibido;
                navegação entre classes é sempre documento completo. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: compartilhado com (ferramentas) */}
            <a
              href="/"
              className="py-2 text-base font-semibold text-text no-underline hover:underline"
            >
              Portal de Loterias
            </a>
          </li>
          <li>
            {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: cruza root layout */}
            <a
              href="/conferir"
              className="inline-flex min-h-11 items-center py-2 text-sm text-text-muted no-underline hover:underline"
            >
              Conferir apostas
            </a>
          </li>
          <li>
            {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: cruza root layout */}
            <a
              href="/mega-sena"
              className="inline-flex min-h-11 items-center py-2 text-sm text-text-muted no-underline hover:underline"
            >
              Mega-Sena
            </a>
          </li>
        </ul>
      </nav>
    </header>
  );
}
