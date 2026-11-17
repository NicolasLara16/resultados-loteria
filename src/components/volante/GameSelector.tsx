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
/**
 * Cartões SÓLIDOS coloridos das modalidades (protótipo .games/.game +
 * parecer B1/B3): fundo na cor da modalidade (token via .theme-<slug>,
 * CSP-safe), texto claro, 6 bolinhas decorativas e a regra em uma linha.
 * Habilitadas = link `<a href>` de documento completo; as demais = cartão
 * colorido com selo "em breve" legível (o cartão NÃO fica apagado).
 * Sem logos/marca da CAIXA (B3). Server-safe.
 *
 * MV2-02 (docs/19 §6.4): em < 640px o seletor vira TRILHO HORIZONTAL
 * compacto (`flex overflow-x-auto snap-x`, pílulas `w-[148px] shrink-0`
 * com o próximo cartão parcialmente visível; sem os 6 pontinhos no mobile,
 * que são `hidden sm:flex`). Em >= 640px mantém a grade de cards. Sem JS:
 * só CSS; `aria-current="page"` e `<nav aria-label>` preservados.
 */
export function GameSelector({ modalidades, activeSlug, enabledSlugs }: GameSelectorProps) {
  const habilitados = new Set(enabledSlugs ?? modalidades.map((m) => m.slug));
  return (
    <nav aria-label="Modalidades do conferidor">
      <ul className="flex snap-x gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible sm:gap-2.5 sm:pb-0 lg:grid-cols-8">
        {modalidades.map((m) => {
          const ativa = activeSlug !== undefined && m.slug === activeSlug;
          const linkavel = !m.blocked && habilitados.has(m.slug);
          const classes = [
            `volante-theme theme-${m.theme.token}`,
            // MV2-02: pílula horizontal compacta no mobile (min-h-12, largura
            // fixa para sinalizar continuidade do trilho); card alto >= 640px
            // (parecer adm-design BAIXO: h-full para linhas uniformes).
            'relative flex h-full min-h-12 w-[148px] shrink-0 snap-start flex-col justify-center gap-0.5 rounded-2xl border-2 border-accent bg-accent p-2.5 text-accent-ink text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus transition-transform sm:min-h-24 sm:w-auto sm:justify-between sm:gap-1.5 sm:p-3',
            ativa ? 'ring-[3px] ring-text ring-offset-2 ring-offset-bg' : 'hover:scale-[1.02]',
          ].join(' ');
          const corpo = (
            <>
              <b className="text-[1.05rem] font-extrabold leading-tight">
                {linkavel ? m.name : `${m.name} · em breve`}
              </b>
              {/* Resumo só >= 640px (pílula compacta no mobile). */}
              <span className="hidden text-[0.78rem] leading-snug opacity-95 sm:inline">
                {m.resumo}
              </span>
              {/* Pontinhos decorativos: apenas >= 640px (UX-2/MV2-10). */}
              <span aria-hidden="true" className="mt-0.5 hidden flex-wrap gap-1 sm:flex">
                {Array.from({ length: 6 }, (_, i) => (
                  <i key={i} className="block h-3 w-3 rounded-full bg-accent-ink/85" />
                ))}
              </span>
            </>
          );
          return (
            <li key={m.id} className="sm:h-full">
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
