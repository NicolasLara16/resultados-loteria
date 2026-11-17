'use client';

import { useEffect, useRef } from 'react';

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
 * Sem logos/marca da CAIXA (B3).
 *
 * MV2-02 (docs/19 §6.4) + correções do adm-design (M2): em < 768px o seletor
 * vira TRILHO HORIZONTAL compacto (pílulas `w-[148px] shrink-0 snap-start`,
 * com o próximo cartão parcialmente visível; sem resumo/pontinhos) — o
 * breakpoint é `md:` (e não `sm:`) para a PAISAGEM 640×360 continuar
 * compacta (volante <= ~380px). O trilho tem padding interno para o RING da
 * pílula ativa não ser cortado pelo overflow-x e faz scroll automático até a
 * pílula ativa ao montar (inline: center, respeitando reduced-motion).
 * Em >= 768px mantém a grade de cards. `aria-current="page"` e
 * `<nav aria-label>` preservados; zero telemetria.
 */
export function GameSelector({ modalidades, activeSlug, enabledSlugs }: GameSelectorProps) {
  const habilitados = new Set(enabledSlugs ?? modalidades.map((m) => m.slug));
  const ativaRef = useRef<HTMLLIElement | null>(null);

  // Correção M2 [MEDIA 1]: em Quina/Lotomania (3ª/4ª pílula) a ativa nasce
  // fora do trilho — traz o centro dela para a viewport (no desktop o trilho
  // não rola: 'nearest' não desloca nada).
  useEffect(() => {
    const el = ativaRef.current;
    if (!el) return;
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({
      block: 'nearest',
      inline: 'center',
      behavior: reduzir ? 'auto' : 'smooth',
    });
  }, [activeSlug]);

  return (
    <nav aria-label="Modalidades do conferidor">
      <ul className="flex snap-x gap-2 overflow-x-auto p-1.5 pb-2 -m-1.5 md:m-0 md:grid md:grid-cols-2 md:overflow-visible md:p-0 md:gap-2.5 lg:grid-cols-8">
        {modalidades.map((m) => {
          const ativa = activeSlug !== undefined && m.slug === activeSlug;
          const linkavel = !m.blocked && habilitados.has(m.slug);
          const classes = [
            `volante-theme theme-${m.theme.token}`,
            // MV2-02: pílula horizontal compacta no mobile (min-h-12, largura
            // fixa para sinalizar continuidade do trilho); card alto >= 768px
            // (parecer adm-design BAIXO: h-full para linhas uniformes).
            'relative flex h-full min-h-12 w-[148px] shrink-0 snap-start flex-col justify-center gap-0.5 rounded-2xl border-2 border-accent bg-accent p-2.5 text-accent-ink text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus transition-transform md:min-h-24 md:w-auto md:justify-between md:gap-1.5 md:p-3',
            ativa ? 'ring-[3px] ring-text ring-offset-2 ring-offset-bg' : 'hover:scale-[1.02]',
          ].join(' ');
          const corpo = (
            <>
              <b className="text-[1.05rem] font-extrabold leading-tight">
                {linkavel ? m.name : `${m.name} · em breve`}
              </b>
              {/* Resumo só >= 768px (pílula compacta no mobile). */}
              <span className="hidden text-xs leading-snug opacity-95 md:inline">{m.resumo}</span>
              {/* Pontinhos decorativos: apenas >= 768px (UX-2/MV2-10). */}
              <span aria-hidden="true" className="mt-0.5 hidden flex-wrap gap-1 md:flex">
                {Array.from({ length: 6 }, (_, i) => (
                  <i key={i} className="block h-3 w-3 rounded-full bg-accent-ink/85" />
                ))}
              </span>
            </>
          );
          return (
            <li key={m.id} className="md:h-full" ref={ativa ? ativaRef : undefined}>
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
