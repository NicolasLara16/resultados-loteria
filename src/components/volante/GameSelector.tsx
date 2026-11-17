import type { VolanteModalityConfig } from './config';

export interface GameSelectorProps {
  modalidades: readonly VolanteModalityConfig[];
  /** Slug da modalidade corrente (se dentro de /[loteria]/conferir). */
  activeSlug?: string;
  /**
   * B1/D34: slugs HABILITADOS (registry). Os demais aparecem "em breve",
   * SEM link (nada de rota 404 disfarçada de cartão).
   */
  enabledSlugs?: readonly string[];
}

/**
 * Cartões SÓLIDOS coloridos das modalidades (protótipo .games/.game +
 * parecer B1/B3): fundo na cor da modalidade (token via .theme-<slug>,
 * CSP-safe), texto claro, 6 bolinhas decorativas e a regra em uma linha.
 * Habilitadas = link `<a href>` de documento completo; as demais = cartão
 * colorido com selo "em breve" legível (o cartão NÃO fica apagado).
 * Sem logos/marca da CAIXA (B3). Server-safe.
 */
export function GameSelector({ modalidades, activeSlug, enabledSlugs }: GameSelectorProps) {
  const habilitados = new Set(enabledSlugs ?? modalidades.map((m) => m.slug));
  return (
    <nav aria-label="Modalidades do conferidor">
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        {modalidades.map((m) => {
          const ativa = activeSlug !== undefined && m.slug === activeSlug;
          const linkavel = !m.blocked && habilitados.has(m.slug);
          const classes = [
            `volante-theme theme-${m.theme.token}`,
            // Parecer adm-design (BAIXO): h-full nos cartões do desktop — as
            // linhas do grid ficam com altura uniforme (resumos de tamanhos
            // diferentes não deixam cartões vizinhos desiguais).
            'relative flex h-full min-h-24 flex-col justify-between gap-1.5 rounded-2xl border-2 border-accent bg-accent p-3 text-accent-ink text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus transition-transform',
            ativa ? 'ring-[3px] ring-text ring-offset-2 ring-offset-bg' : 'hover:scale-[1.02]',
          ].join(' ');
          const corpo = (
            <>
              <b className="text-[1.05rem] font-extrabold leading-tight">
                {linkavel ? m.name : `${m.name} · em breve`}
              </b>
              <span className="text-[0.78rem] leading-snug opacity-95">{m.resumo}</span>
              <span aria-hidden="true" className="mt-0.5 flex flex-wrap gap-1">
                {Array.from({ length: 6 }, (_, i) => (
                  <i key={i} className="block h-3 w-3 rounded-full bg-white/90" />
                ))}
              </span>
            </>
          );
          return (
            <li key={m.id}>
              {!linkavel ? (
                <span
                  className={`${classes} block cursor-not-allowed`}
                  aria-disabled="true"
                  title={m.blocked?.reason ?? undefined}
                >
                  {corpo}
                </span>
              ) : (
                <a
                  href={`/${m.slug}/conferir`}
                  aria-current={ativa ? 'page' : undefined}
                  className={`${classes} block no-underline`}
                >
                  {corpo}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
