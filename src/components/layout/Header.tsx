/**
 * Header compartilhado pelas duas classes de rota (docs/00 D21: componentes
 * visuais podem ser compartilhados por import, desde que sem script de
 * terceiro). Todos os links são <a href> nativos: navegar entre o informativo
 * e as ferramentas é sempre documento completo, nunca transição cliente.
 *
 * MV2-01 (docs/19 §6.4, Revisão mobile v2): em < 768px a barra fica em LINHA
 * ÚNICA (min-h-14, ≤ 60px) com marca à esquerda, CTA "Conferir" (min-h-11) e
 * o menu das modalidades num `<details><summary>` NATIVO "Loterias" (0 KB de
 * JS; painel absoluto abaixo da barra, itens com min-h-11). Em >= 768px
 * mantém a barra horizontal completa. Alvos >= 44×44 no mobile (WCAG 2.5.8).
 */
import { listEnabled } from '@/lotteries/core/registry';

export function Header() {
  const modalidades = listEnabled();
  return (
    <header className="border-b border-border bg-surface">
      <nav aria-label="Navegação principal">
        {/* MOBILE (< 768px): linha única com menu <details> nativo.
            `relative` na BARRA (largura total — correção adm-design M1): o
            painel do menu aberto ocupa a largura inteira da tela. */}
        <div className="relative flex min-h-14 max-h-[60px] items-center justify-between gap-1 px-3 md:hidden">
          {/* D21: barra compartilhada com (ferramentas) — <a href>, nunca Link. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: recarga completa */}
          <a
            href="/"
            className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap py-2 text-base font-semibold text-text no-underline hover:underline"
          >
            Portal de Loterias
          </a>
          <div className="flex items-center gap-1">
            {/* D21: cruza root layout — documento completo, nunca next/link. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: recarga completa */}
            <a
              href="/conferir"
              className="inline-flex min-h-11 items-center whitespace-nowrap px-2 py-2 text-sm font-semibold text-text no-underline hover:underline"
            >
              Conferir
            </a>
            <details>
              <summary className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-text hover:bg-surface-muted [&::-webkit-details-marker]:hidden">
                Loterias ▾
              </summary>
              {/* Painel absoluto — âncora é a BARRA (`relative` nela), largura
                  inteira da tela (correção adm-design M1). */}
              <div className="absolute left-0 right-0 top-full z-30 rounded-b-xl border-b border-border bg-surface shadow-lg">
                <ul className="py-1">
                  {modalidades.map((modulo) => (
                    <li key={modulo.id}>
                      <a
                        href={`/${modulo.slug}`}
                        className="flex min-h-11 items-center px-4 text-sm text-text no-underline hover:bg-surface-muted"
                      >
                        {modulo.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          </div>
        </div>

        {/* DESKTOP (>= 768px): barra horizontal completa (comportamento atual). */}
        <ul className="hidden w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 sm:px-6 md:flex md:mx-auto md:min-h-14">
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
          {modalidades.map((modulo) => (
            <li key={modulo.id}>
              {/* D21: cruza root layout — recarga completa obrigatória, nunca next/link. */}
              <a
                href={`/${modulo.slug}`}
                className="inline-flex min-h-11 items-center py-2 text-sm text-text-muted no-underline hover:underline"
              >
                {modulo.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
