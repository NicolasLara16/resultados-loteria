/**
 * Builders PUROS de JSON-LD (docs/18 §1.6, D59/D63; etapa B) — restrição
 * D59: SÓ `WebSite`, `Organization`, `BreadcrumbList`, `WebPage` (concurso e
 * editoriais), `CollectionPage` (hub) e `ItemList` (histórico p.1). NENHUM
 * `Event` (diretriz do Google: evento físico aberto ao público com
 * endereço — a página de resultado é registro de sorteio passado, S1/S2) e
 * NENHUM `Dataset` (dado da CAIXA sem licença declarada). `FAQPage` só com
 * FAQ REAL e visível na página (1:1).
 *
 * - Nenhum campo inventado: tudo o que entra vem do parâmetro (o chamador
 *   passa dados do `Draw` real ou da identidade do site).
 * - URLs chegam ABSOLUTAS (o chamador usa `src/lib/seo/site.ts` — fonte
 *   única, D62).
 * - Cada nó é validado por Zod (`JsonLdNodeSchema`) — schema mínimo
 *   próprio, sem dependência nova (docs/18 §3.1).
 *
 * O ESCAPE de `<`, `>`, `&`, U+2028 e U+2029 é do componente `JsonLd`
 * (`json-ld.tsx`, docs/13 BAIXO-2 antecipado — X4).
 */

import { z } from 'zod';

import { SITE_LOCALE } from './site';

/** Nome do tipo schema.org permitido nesta fase (D59 — sem Event/Dataset). */
export type JsonLdType =
  | 'WebSite'
  | 'Organization'
  | 'BreadcrumbList'
  | 'WebPage'
  | 'CollectionPage'
  | 'ItemList'
  | 'FAQPage';

const ContextSchema = z.literal('https://schema.org');

/** URL absoluta (http(s)://...) — nada de URL relativa no JSON-LD. */
const AbsoluteUrlSchema = z
  .string()
  .regex(/^https?:\/\/[^\s]+$/u, 'URL absoluta obrigatória no JSON-LD (D62)');

const InLanguageSchema = z.string().min(2).default(SITE_LOCALE);

export const WebSiteNodeSchema = z.object({
  '@context': ContextSchema,
  '@type': z.literal('WebSite'),
  name: z.string().min(1),
  url: AbsoluteUrlSchema,
  inLanguage: InLanguageSchema,
});

export const OrganizationNodeSchema = z.object({
  '@context': ContextSchema,
  '@type': z.literal('Organization'),
  name: z.string().min(1),
  url: AbsoluteUrlSchema,
  inLanguage: InLanguageSchema,
});

export const BreadcrumbItemSchema = z.object({
  '@type': z.literal('ListItem'),
  position: z.number().int().min(1),
  name: z.string().min(1),
  item: AbsoluteUrlSchema,
});

export const BreadcrumbListNodeSchema = z.object({
  '@context': ContextSchema,
  '@type': z.literal('BreadcrumbList'),
  itemListElement: z.array(BreadcrumbItemSchema).min(1),
});

/** `WebPage` (concurso/editoriais) e `CollectionPage` (hub), D63. */
export const WebPageNodeSchema = z.object({
  '@context': ContextSchema,
  '@type': z.union([z.literal('WebPage'), z.literal('CollectionPage')]),
  name: z.string().min(1),
  url: AbsoluteUrlSchema,
  description: z.string().min(1),
  inLanguage: InLanguageSchema,
  isPartOf: z
    .object({
      '@type': z.literal('WebSite'),
      name: z.string().min(1),
      url: AbsoluteUrlSchema,
    })
    .optional(),
});

export const ItemListEntrySchema = z.object({
  '@type': z.literal('ListItem'),
  position: z.number().int().min(1),
  name: z.string().min(1),
  url: AbsoluteUrlSchema,
});

export const ItemListNodeSchema = z.object({
  '@context': ContextSchema,
  '@type': z.literal('ItemList'),
  itemListElement: z.array(ItemListEntrySchema).min(1),
});

export const FaqAnswerSchema = z.object({
  '@type': z.literal('Answer'),
  text: z.string().min(1),
});

export const FaqQuestionSchema = z.object({
  '@type': z.literal('Question'),
  name: z.string().min(1),
  acceptedAnswer: FaqAnswerSchema,
});

export const FaqPageNodeSchema = z.object({
  '@context': ContextSchema,
  '@type': z.literal('FAQPage'),
  mainEntity: z.array(FaqQuestionSchema).min(1),
});

/** União de TODOS os nós emitíveis nesta fase (D59/D63). */
export const JsonLdNodeSchema = z.union([
  WebSiteNodeSchema,
  OrganizationNodeSchema,
  BreadcrumbListNodeSchema,
  WebPageNodeSchema,
  ItemListNodeSchema,
  FaqPageNodeSchema,
]);

export type JsonLdNode = z.infer<typeof JsonLdNodeSchema>;
export type WebPageNode = z.infer<typeof WebPageNodeSchema>;
export type BreadcrumbNode = z.infer<typeof BreadcrumbListNodeSchema>;
export type ItemListNode = z.infer<typeof ItemListNodeSchema>;
export type FaqPageNode = z.infer<typeof FaqPageNodeSchema>;

/** Valida contra um schema Zod específico; falha com mensagem clara. */
function assertNode<T>(schema: z.ZodType<T>, node: unknown): T {
  const parsed = schema.safeParse(node);
  if (!parsed.success) {
    throw new RangeError(`JSON-LD fora do contrato D59/D63: ${String(parsed.error).slice(0, 200)}`);
  }
  return parsed.data;
}

/** Valida e devolve o nó tipado; nó fora do contrato (ou Event/Dataset) falha. */
export function assertJsonLdNode(node: unknown): JsonLdNode {
  return assertNode(JsonLdNodeSchema, node);
}

/** Home: `WebSite` + `Organization` (docs/18 §1.6) — sem SearchAction. */
export function websiteJsonLd(input: {
  siteName: string;
  url: string;
}): z.infer<typeof WebSiteNodeSchema> {
  return assertNode(WebSiteNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: input.siteName,
    url: input.url,
    inLanguage: SITE_LOCALE,
  });
}

/** Home: `Organization` = o portal (sem logo da CAIXA, sem marca oficial). */
export function organizationJsonLd(input: {
  siteName: string;
  url: string;
}): z.infer<typeof OrganizationNodeSchema> {
  return assertNode(OrganizationNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: input.siteName,
    url: input.url,
    inLanguage: SITE_LOCALE,
  });
}

/**
 * Trilha (todas exceto a home; docs/18 §1.6): igual à trilha visível — os
 * itens chegam PRONTOS, com URL absoluta e na ordem da trilha.
 */
export function breadcrumbJsonLd(items: readonly { name: string; url: string }[]): BreadcrumbNode {
  return assertNode(BreadcrumbListNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  });
}

/** Concurso e páginas editoriais: `WebPage` (D59; substitui o Event). */
export function webPageJsonLd(input: {
  name: string;
  url: string;
  description: string;
  site?: { name: string; url: string };
  inLanguage?: string;
}): WebPageNode {
  return assertNode(WebPageNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: input.name,
    url: input.url,
    description: input.description,
    inLanguage: input.inLanguage ?? SITE_LOCALE,
    ...(input.site
      ? { isPartOf: { '@type': 'WebSite', name: input.site.name, url: input.site.url } }
      : {}),
  });
}

/** Hub com bloco editorial: `CollectionPage` (subtipo de WebPage; D63). */
export function collectionPageJsonLd(input: {
  name: string;
  url: string;
  description: string;
  site?: { name: string; url: string };
}): WebPageNode {
  return assertNode(WebPageNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: input.name,
    url: input.url,
    description: input.description,
    inLanguage: SITE_LOCALE,
    ...(input.site
      ? { isPartOf: { '@type': 'WebSite', name: input.site.name, url: input.site.url } }
      : {}),
  });
}

/** Histórico p.1: lista dos concursos da página (URL + nome). */
export function itemListJsonLd(items: readonly { name: string; url: string }[]): ItemListNode {
  return assertNode(ItemListNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  });
}

/**
 * FAQ APENAS com FAQ real e visível na página (1:1; D59) — a etapa 4B/D
 * só chama quando a página tem o bloco renderizado.
 */
export function faqPageJsonLd(faqs: readonly { question: string; answer: string }[]): FaqPageNode {
  return assertNode(FaqPageNodeSchema, {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  });
}
