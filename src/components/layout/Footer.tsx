/**
 * Footer compartilhado pelas duas classes de rota (D21), sem script de
 * terceiro. Links institucionais também são <a href> nativos.
 */
export function Footer() {
  return (
    <footer className="mt-12 border-t border-border bg-surface">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <p className="text-sm text-text-muted">
          Site independente, sem vínculo com a CAIXA. O comprovante oficial de qualquer prêmio é o
          bilhete impresso em casa lotérica credenciada.
        </p>
        <p className="mt-2 text-sm text-text-muted">
          Loterias da CAIXA são vedadas a menores de 18 anos. Aposte com responsabilidade.
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-2 gap-y-2">
          {[
            ['/', 'Início'],
            ['/sobre', 'Sobre'],
            ['/politica-de-privacidade', 'Privacidade'],
            ['/termos-de-uso', 'Termos de uso'],
            ['/contato', 'Contato'],
          ].map(([href, label]) => (
            <li key={href}>
              <a
                href={href}
                // Correção adm-design (M1, BAIXA): alvo >= 44×44 — padding
                // horizontal garante a largura mínima de toque.
                className="inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm text-text-muted no-underline hover:underline"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
