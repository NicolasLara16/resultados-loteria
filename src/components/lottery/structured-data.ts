/**
 * Construtores de JSON-LD (docs/10 §6.3): objetos puros, injetados como
 * `<script type="application/ld+json">` pelo componente `JsonLd`.
 * Conservador: nada de campos inventados (Event só com dados reais do Draw).
 */

export interface JsonLdObject {
  [key: string]: unknown;
}

export function websiteJsonLd(baseUrl: string): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Portal de Loterias',
    url: baseUrl,
    inLanguage: 'pt-BR',
  };
}

export function organizationJsonLd(baseUrl: string): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Portal de Loterias',
    url: baseUrl,
    inLanguage: 'pt-BR',
  };
}

export function breadcrumbJsonLd(
  baseUrl: string,
  itens: { name: string; path: string }[],
): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: itens.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${baseUrl}${item.path}`,
    })),
  };
}

/** Event do sorteio: só campos reais do Draw (docs/10 §6.3 — sem inventar). */
export function eventJsonLd(
  baseUrl: string,
  dados: { name: string; drawDate: string; location?: string },
): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: dados.name,
    startDate: dados.drawDate,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(dados.location ? { location: { '@type': 'Place', name: dados.location } } : {}),
    url: `${baseUrl}`,
  };
}
