import { ContestNavGoto } from './ContestNavGoto';

export interface ContestNavProps {
  currentContest: number;
  firstContest: number;
  lastContest: number;
  /** Base das páginas de concurso, ex.: "/mega-sena/concurso" (docs/10 §3.5). */
  baseUrl: string;
}

/**
 * Navegador entre concursos (docs/10 §3.5). Server-safe, puro; os limites
 * vêm do SnapshotInfo do DataState — nenhuma chamada de I/O.
 * Links internos do informativo: <a href> nativo (dinâmico, fora do alcance
 * da regra no-html-link-for-pages; D21 exige <a> apenas ao cruzar para
 * /conferir, o que não acontece aqui).
 */
export function ContestNav({
  currentContest,
  firstContest,
  lastContest,
  baseUrl,
}: ContestNavProps) {
  const prevContest = currentContest > firstContest ? currentContest - 1 : null;
  const nextContest = currentContest < lastContest ? currentContest + 1 : null;
  // Atalho "Último": hub da modalidade (baseUrl sem o sufixo /concurso).
  const hubHref = baseUrl.endsWith('/concurso') ? baseUrl.slice(0, -'/concurso'.length) : baseUrl;

  const linkClasses =
    'inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-text no-underline hover:bg-surface-muted';
  const disabledClasses =
    'inline-flex min-h-11 items-center rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm font-semibold text-text-muted opacity-60';

  return (
    <nav aria-label="Navegação entre concursos" className="not-prose">
      <ul className="flex flex-wrap items-center gap-2">
        <li>
          {prevContest === null ? (
            <span aria-disabled="true" className={disabledClasses}>
              Anterior
            </span>
          ) : (
            <a
              href={`${baseUrl}/${prevContest}`}
              className={linkClasses}
              aria-label={`Concurso anterior: ${prevContest}`}
            >
              ← Anterior
            </a>
          )}
        </li>
        <li>
          <a href={hubHref} className={linkClasses} aria-label={`Último concurso: ${lastContest}`}>
            Último
          </a>
        </li>
        <li>
          {nextContest === null ? (
            <span aria-disabled="true" className={disabledClasses}>
              Próximo
            </span>
          ) : (
            <a
              href={`${baseUrl}/${nextContest}`}
              className={linkClasses}
              aria-label={`Próximo concurso: ${nextContest}`}
            >
              Próximo →
            </a>
          )}
        </li>
      </ul>
      <ContestNavGoto firstContest={firstContest} lastContest={lastContest} baseUrl={baseUrl} />
    </nav>
  );
}
