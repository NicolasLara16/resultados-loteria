import Link from 'next/link';

import { EDITORIAL_PAGES, isEditorialPublished, editorialRoute } from './editorial-registry';

export interface ModalitySubnavProps {
  /** Slug de URL da modalidade ("mega-sena"). */
  slug: string;
  /** Nome canônico ("Mega-Sena"). */
  name: string;
  /** Path da página atual (para `aria-current="page"`), com "/" inicial. */
  activePath?: string;
}

/** Rótulos pt-BR das páginas do contrato (docs/19 §2.2). */
const ROTULOS: Record<string, string> = {
  hub: 'Últimos resultados',
  'como-jogar': 'Como jogar',
  'como-conferir': 'Como conferir',
  'regras-e-premiacao': 'Regras e premiação',
  'calendario-de-sorteios': 'Calendário',
  'perguntas-frequentes': 'Perguntas frequentes',
};

/**
 * `ModalitySubnav` (Etapa 4C/E; docs/19 §2.2 item 1): navegação dos pilares
 * da modalidade. Só lista páginas PUBLICADAS (D65 + HOLD — nada de rota 404
 * disfarçada) e o CTA para o conferidor é `<a href>` NATIVO — cruza root
 * layout, navegação de documento completo (D21; nunca next/link). Os links
 * internos do `(informativo)` usam `next/link` (mesma classe de rota).
 */
export function ModalitySubnav({ slug, name, activePath }: ModalitySubnavProps) {
  const links = EDITORIAL_PAGES.filter(
    (page) => page !== 'concurso' && isEditorialPublished(`${slugToId(slug)}`, page),
  );
  return (
    <nav aria-label={`Seções de ${name}`}>
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link
            href={`/${slug}`}
            aria-current={activePath === `/${slug}` ? 'page' : undefined}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-text no-underline hover:bg-surface-muted aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
          >
            {ROTULOS.hub}
          </Link>
        </li>
        {links.map((page) => {
          const href = editorialRoute(slug, page);
          return (
            <li key={page}>
              <Link
                href={href}
                aria-current={activePath === href ? 'page' : undefined}
                className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-text no-underline hover:bg-surface-muted aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
              >
                {ROTULOS[page] ?? page}
              </Link>
            </li>
          );
        })}
        <li>
          <Link
            href={`/${slug}/historico`}
            aria-current={activePath === `/${slug}/historico` ? 'page' : undefined}
            className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold text-text no-underline hover:bg-surface-muted aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink"
          >
            Histórico
          </Link>
        </li>
        <li>
          {/* D21: cruza root layout — documento completo, NUNCA next/link. */}
          <a
            href={`/${slug}/conferir`}
            className="inline-flex min-h-11 items-center rounded-full bg-action px-4 text-sm font-semibold text-on-action no-underline hover:brightness-110"
          >
            Conferir apostas
          </a>
        </li>
      </ul>
    </nav>
  );
}

/** id canônico pelo slug (R2): 'mega-sena' → 'megasena'. */
function slugToId(slug: string): string {
  return slug.replaceAll('-', '');
}
