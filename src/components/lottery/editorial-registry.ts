/**
 * REGISTRO EDITORIAL (Etapa 4C/E; docs/18 §4 linha 9, docs/19 §2/§2.2, D65).
 *
 * Deriva, de forma DETERMINÍSTICA, quais páginas editoriais estão
 * publicadas — `published` NÃO é flag manual (X6/D65): vem de
 * `evaluatePublication` (4B: sem erros de placeholder/fato, volume mínimo de
 * docs/19 §2.3 e similaridade < 0,5 entre modalidades) sobre a copy real de
 * `src/lotteries/<id>/editorial.ts` das modalidades de `listEnabled()`.
 *
 * **HOLD temporário (ressalva V2 do adm-design):** as páginas em
 * `EDITORIAL_HOLD` ficam FORA de publicação, sitemap e links internos até o
 * adm-design commitar a correção da copy (o manager avisa e o HOLD é
 * removido). É uma constante ÚNICA, comentada e testada — única fonte do
 * bloqueio. Página retida = `published: false` determinístico (404 fora das
 * rotas novas; no hub/concurso existentes, o BLOCO editorial não renderiza).
 *
 * Server-safe: importado por páginas/sitemap; nada de `use client`.
 */

import {
  EDITORIAL_PAGES,
  EditorialSchema,
  evaluatePublication,
  type Editorial,
  type EditorialPage,
  type PageReport,
} from '@/lotteries/core/editorial';
import { getById, listEnabled } from '@/lotteries/core/registry';
import { megaSenaEditorial } from '@/lotteries/megasena/editorial';
import { lotofacilEditorial } from '@/lotteries/lotofacil/editorial';
import { quinaEditorial } from '@/lotteries/quina/editorial';
import { lotomaniaEditorial } from '@/lotteries/lotomania/editorial';

// --- HOLD temporário (ressalva V2 do adm-design) ----------------------------

export interface EditorialHold {
  lottery: string;
  page: EditorialPage;
  /** Motivo rastreável (referência à correção V2 pendente). */
  motivo: string;
}

/**
 * ÚNICA fonte do HOLD (ressalva V2): 3 páginas/trechos em correção pelo
 * adm-design — Mega-Sena hub e calendário (trecho sobre os 15% da Virada) e
 * Quina como-conferir (exemplo de prêmios). Quando o adm-design commitar a
 * correção, o manager avisa e estas entradas são REMOVIDAS.
 */
export const EDITORIAL_HOLD: readonly EditorialHold[] = Object.freeze([
  {
    lottery: 'megasena',
    page: 'hub',
    motivo: 'V2: trecho sobre os 15% da Virada em correção pelo adm-design',
  },
  {
    lottery: 'megasena',
    page: 'calendario-de-sorteios',
    motivo: 'V2: trecho sobre os 15% da Virada em correção pelo adm-design',
  },
  {
    lottery: 'quina',
    page: 'como-conferir',
    motivo: 'V2: exemplo de prêmios em correção pelo adm-design',
  },
]);

/** A página está no HOLD temporário? */
export function editorialHeld(lottery: string, page: EditorialPage): boolean {
  return EDITORIAL_HOLD.some((h) => h.lottery === lottery && h.page === page);
}

// --- Derivação determinística -------------------------------------------------

const COPY: readonly { lottery: string; editorial: unknown }[] = listEnabled().map((mod) => {
  const copy = {
    megasena: megaSenaEditorial,
    lotofacil: lotofacilEditorial,
    quina: quinaEditorial,
    lotomania: lotomaniaEditorial,
  } as Record<string, unknown>;
  return { lottery: mod.id, editorial: copy[mod.id] };
});

const RULES = listEnabled().map((mod) => ({ lottery: mod.id, rules: getById(mod.id)!.rules! }));

function reportsById(): Map<string, PageReport> {
  const entries = COPY.map(({ lottery, editorial }) => ({
    editorial,
    rules: RULES.find((r) => r.lottery === lottery)!.rules!,
  }));
  const reports = evaluatePublication(entries);
  return new Map(reports.map((r) => [`${r.lottery}/${r.page}`, r]));
}

const REPORTS = reportsById();

/** Parsed copy per modalidade (EditorialSchema) for rendering in the pages. */
const PARSED_COPY: Map<string, Editorial> = new Map(
  COPY.flatMap(({ lottery, editorial }) => {
    const parsed = EditorialSchema.safeParse(editorial);
    return parsed.success ? [[lottery, parsed.data]] : [];
  }),
);

/** Parsed and validated copy of the modality (or undefined if the schema fails). */
export function editorialCopy(lottery: string): Editorial | undefined {
  return PARSED_COPY.get(lottery);
}

export interface EditorialPageState {
  lottery: string;
  page: EditorialPage;
  /** DERIVADO (D65) e retido pelo HOLD: false = 404/fora do sitemap. */
  published: boolean;
  /** Retida pelo HOLD temporário (ressalva V2 do adm-design). */
  held: boolean;
  words: number;
  minWords: number;
  errors: string[];
}

/** Estado derivado de UMA página (published = report && !HOLD). */
export function editorialPageState(lottery: string, page: EditorialPage): EditorialPageState {
  const report = REPORTS.get(`${lottery}/${page}`);
  const held = editorialHeld(lottery, page);
  return {
    lottery,
    page,
    published: (report?.published ?? false) && !held,
    held,
    words: report?.words ?? 0,
    minWords: report?.minWords ?? 0,
    errors:
      held && (report?.published ?? false)
        ? ['HOLD (ressalva V2 do adm-design): trecho em correção']
        : (report?.errors ?? []),
  };
}

/** A página editorial está PUBLICADA (D65 + HOLD)? */
export function isEditorialPublished(lottery: string, page: EditorialPage): boolean {
  return editorialPageState(lottery, page).published;
}

/** Relatório completo (para auditoria V2 e testes). */
export function editorialReport(lottery: string, page: EditorialPage): PageReport | undefined {
  return REPORTS.get(`${lottery}/${page}`);
}

// --- Rotas canônicas das 5 páginas NOVAS (docs/19 §2.2) -----------------------

/** Páginas do contrato (7 pilares — reexportado para páginas/sitemap). */
export { EDITORIAL_PAGES };

/** Rotas editoriais NOVAS (o hub e o concurso já existem — bloco anti-thin). */
export const EDITORIAL_NOVAS = [
  'como-jogar',
  'como-conferir',
  'regras-e-premiacao',
  'calendario-de-sorteios',
  'perguntas-frequentes',
] as const satisfies readonly EditorialPage[];

/** Path canônico de qualquer página editorial pelo SLUG de URL. */
export function editorialRoute(slug: string, page: EditorialPage): string {
  if (page === 'hub') return `/${slug}`;
  if (page === 'concurso') return `/${slug}/concurso`; // páginas individuais na rota por número
  return `/${slug}/${page}`;
}

/** Todas as rotas editoriais publicadas (D65 + HOLD) para o SITEMAP.
 *  Só as 5 rotas NOVAS: hub e concurso são páginas de DADOS (D35 — entram
 *  pelo filtro de concursos existentes; o HOLD delas controla apenas o
 *  bloco anti-thin renderizado, não o sitemap). */
export function editorialSitemapPaths(): string[] {
  const out: string[] = [];
  for (const mod of listEnabled()) {
    for (const page of EDITORIAL_NOVAS) {
      if (isEditorialPublished(mod.id, page)) {
        out.push(editorialRoute(mod.slug, page));
      }
    }
  }
  return out;
}
