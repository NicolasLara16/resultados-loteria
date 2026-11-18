/**
 * Builders PUROS de metadata por rota (docs/18 §1.2/§1.5/§1.7; etapa B).
 *
 * - Tudo vem do `Draw` REAL (S1–S3): nenhum texto inventado, nenhum número
 *   que não esteja no parâmetro; nada promete prêmio.
 * - Limites do docs/18 §1.2: `title` ≤ 60, `description` ≤ 155 — os
 *   builders LANÇAM `RangeError` se um futuro nome de modalidade estourar
 *   (falha no build, não na página viva).
 * - Canonical ABSOLUTA a partir de `SITE_URL` (`src/lib/seo/site.ts`,
 *   fonte única, D62) — nunca de Host header.
 * - `robots` por estado (D28/D57/§8.1): `index`; `noindex,follow` no
 *   histórico p. ≥ 2; `noindex` em concurso `parcial` (rateio em apuração)
 *   e em `unavailable`.
 * - OG/Twitter (§1.7, D60): `summary_large_image` (a imagem por modalidade
 *   é da etapa F; aqui só os campos de texto), `locale: pt_BR`, `siteName`.
 *
 * Puro: sem I/O, sem Next, sem React; as páginas (etapa D) consomem.
 */

import { z } from 'zod';

import type { Draw } from '../../lotteries/core/types';
import { formatDateBR, padDezena } from '../../components/lottery/format';
import { SITE_NAME, absoluteUrl } from './site';

/** Diretivas `robots` da fase (docs/18 §1.5/§8.1). */
export type RobotsDirective = 'index' | 'noindex,follow' | 'noindex';

export interface PageMetadata {
  /** ≤ 60 caracteres (docs/18 §1.2). */
  title: string;
  /** ≤ 155 caracteres. */
  description: string;
  /** Canonical ABSOLUTA (D62). */
  canonical: string;
  robots: RobotsDirective;
  openGraph: {
    title: string;
    description: string;
    url: string;
    siteName: string;
    locale: 'pt_BR';
    type: 'website';
  };
  twitter: {
    card: 'summary_large_image';
    title: string;
    description: string;
  };
}

export const PageMetadataSchema = z.object({
  title: z.string().min(1).max(60),
  description: z.string().min(1).max(155),
  canonical: z.string().min(1),
  robots: z.enum(['index', 'noindex,follow', 'noindex']),
  openGraph: z.object({
    title: z.string().min(1).max(60),
    description: z.string().min(1).max(155),
    url: z.string().min(1),
    siteName: z.string().min(1),
    locale: z.literal('pt_BR'),
    type: z.literal('website'),
  }),
  twitter: z.object({
    card: z.literal('summary_large_image'),
    title: z.string().min(1).max(60),
    description: z.string().min(1).max(155),
  }),
});

/** Identidade mínima da modalidade (a página passa `getLottery(slug)`). */
export interface ModalityRef {
  /** Nome oficial ("Mega-Sena"). */
  name: string;
  /** Slug de URL exato ("mega-sena", R2). */
  slug: string;
}

export interface SeoOptions {
  /** Injeção para os testes; produção usa `getSiteUrl()` (D62). */
  siteUrl?: string;
}

const MAX_TITLE = 60;
const MAX_DESCRIPTION = 155;

function assertLimits(title: string, description: string, rota: string): void {
  if (title.length > MAX_TITLE) {
    throw new RangeError(`metadata (${rota}): title com ${title.length} > ${MAX_TITLE} caracteres`);
  }
  if (description.length > MAX_DESCRIPTION) {
    throw new RangeError(
      `metadata (${rota}): description com ${description.length} > ${MAX_DESCRIPTION} caracteres`,
    );
  }
}

/** Dezenas do sorteio formatadas como na UI: `06 14 22 30 31 37` (D13). */
export function formatNumbersForSeo(numbers: readonly number[]): string {
  return numbers.map((n) => padDezena(n)).join(' ');
}

function bundle(
  rota: string,
  path: string,
  robots: RobotsDirective,
  title: string,
  description: string,
  siteUrl?: string,
): PageMetadata {
  assertLimits(title, description, rota);
  const canonical = absoluteUrl(path, siteUrl);
  return {
    title,
    description,
    canonical,
    robots,
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: SITE_NAME,
      locale: 'pt_BR',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

/**
 * Hub `/{slug}` (docs/18 §1.2): título e descrição do ÚLTIMO concurso real
 * (dezenas + data + "confira online grátis"). Estado `unavailable` NÃO usa
 * esta função (a página mantém `noindex` — D28).
 */
export function hubMetadata(mod: ModalityRef, draw: Draw, options: SeoOptions = {}): PageMetadata {
  const rota = `hub ${mod.slug}`;
  const path = `/${mod.slug}`;
  const title = `Resultado da ${mod.name} hoje — concurso ${draw.contest}`;
  const dezenas = formatNumbersForSeo(draw.numbers);
  const description = `Dezenas ${dezenas}, sorteado em ${formatDateBR(draw.drawDate)}. Confira seus jogos online grátis.`;
  return bundle(rota, path, 'index', title, description, options.siteUrl);
}

/**
 * Concurso `/{slug}/concurso/{N}` (docs/18 §1.2): dezenas, acumulou ou
 * ganhadores da faixa 1, próximo concurso. `parcial` → `noindex` (§8.1/D28).
 */
export function contestMetadata(
  mod: ModalityRef,
  draw: Draw,
  options: SeoOptions = {},
): PageMetadata {
  const rota = `concurso ${mod.slug}/${draw.contest}`;
  const path = `/${mod.slug}/concurso/${draw.contest}`;
  const title = `${mod.name} ${draw.contest}: resultado de ${formatDateBR(draw.drawDate)}`;
  const dezenas = formatNumbersForSeo(draw.numbers);
  const partes: string[] = [`Dezenas ${dezenas}`];
  if (draw.status === 'parcial') {
    partes.push('rateio em apuração');
  } else {
    const faixa1 = draw.prizes.find((p) => p.tier === 1);
    if (faixa1 !== undefined && faixa1.winners > 0) {
      partes.push(
        faixa1.winners === 1
          ? '1 ganhador na faixa principal'
          : `${faixa1.winners} ganhadores na faixa principal`,
      );
    } else {
      partes.push('acumulou');
    }
  }
  if (draw.nextContest !== undefined) {
    partes.push(`próximo concurso ${draw.nextContest}`);
  }
  const description = `${partes.join(' · ')} na ${mod.name}.`;
  return bundle(
    rota,
    path,
    draw.status === 'parcial' ? 'noindex' : 'index',
    title,
    description,
    options.siteUrl,
  );
}

/**
 * Histórico `/{slug}/historico[/pagina/N]` (docs/18 §1.2/§1.5, D57):
 * p.1 indexável com intervalo de datas REAL; p. ≥ 2 `noindex,follow`.
 */
export function historyMetadata(
  mod: ModalityRef,
  input: {
    page: number;
    /** Concursos e datas reais da página (do snapshot; nunca inventados). */
    firstContest?: number;
    lastContest?: number;
    firstDrawDate?: string;
    lastDrawDate?: string;
  },
  options: SeoOptions = {},
): PageMetadata {
  const rota = `historico ${mod.slug}/p${input.page}`;
  const path =
    input.page === 1 ? `/${mod.slug}/historico` : `/${mod.slug}/historico/pagina/${input.page}`;
  const robots: RobotsDirective = input.page === 1 ? 'index' : 'noindex,follow';
  const title = `Histórico de resultados da ${mod.name}`;
  const description =
    input.page === 1
      ? historyFirstPageDescription(mod.name, input)
      : `Concursos anteriores da ${mod.name} — página ${input.page} do histórico. Os resultados também estão nas páginas individuais.`;
  return bundle(rota, path, robots, title, description, options.siteUrl);
}

function historyFirstPageDescription(
  name: string,
  input: {
    firstContest?: number;
    lastContest?: number;
    firstDrawDate?: string;
    lastDrawDate?: string;
  },
): string {
  const partes: string[] = [];
  if (input.lastContest !== undefined && input.firstContest !== undefined) {
    partes.push(`Concursos ${input.lastContest} a ${input.firstContest}`);
  }
  if (input.lastDrawDate !== undefined && input.firstDrawDate !== undefined) {
    partes.push(`de ${formatDateBR(input.lastDrawDate)} a ${formatDateBR(input.firstDrawDate)}`);
  }
  if (partes.length === 0) {
    return `Todos os resultados anteriores da ${name}: dezenas e rateio de cada concurso.`;
  }
  return `${partes.join(', ')} — dezenas e rateio de cada concurso da ${name}.`;
}

/**
 * Estado `unavailable` (D28): página 200 com `noindex`, SEM números — os
 * builders acima exigem `Draw` real; este é o único caso sem draw.
 */
export function unavailableMetadata(
  mod: ModalityRef,
  path: string,
  options: SeoOptions = {},
): PageMetadata {
  const title = `${mod.name}: resultados temporariamente indisponíveis`;
  const description = `Não foi possível carregar o resultado da ${mod.name} agora. Tente novamente em instantes.`;
  return bundle(`unavailable ${mod.slug}`, path, 'noindex', title, description, options.siteUrl);
}
