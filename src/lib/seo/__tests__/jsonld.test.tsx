/**
 * Contrato dos builders de JSON-LD e do componente `JsonLd` (docs/18 §1.6,
 * D59/D63; etapa B) — restrito a WebSite/Organization/BreadcrumbList/
 * WebPage/CollectionPage/ItemList/FAQPage: NENHUM `Event`, NENHUM
 * `Dataset`; FAQ só com FAQ real; URLs absolutas (D62); escape de `<`, `>`,
 * `&`, U+2028 e U+2029 no `JsonLd` (docs/13 BAIXO-2, antecipado pela X4).
 */

import { renderToStaticMarkup } from 'react-dom/server';

import { describe, expect, it } from 'vitest';

import {
  assertJsonLdNode,
  breadcrumbJsonLd,
  collectionPageJsonLd,
  faqPageJsonLd,
  itemListJsonLd,
  JsonLdNodeSchema,
  organizationJsonLd,
  webPageJsonLd,
  websiteJsonLd,
} from '../jsonld';
import { JsonLd, serializeJsonLd } from '../json-ld';

const SITE = { name: 'Portal de Loterias', url: 'https://portal-loterias.example' };

describe('home: WebSite + Organization (D59, sem SearchAction)', () => {
  it('emite WebSite e Organization validos (Zod), com url absoluta', () => {
    const site = websiteJsonLd({ siteName: SITE.name, url: SITE.url });
    const org = organizationJsonLd({ siteName: SITE.name, url: SITE.url });
    expect(JsonLdNodeSchema.safeParse(site).success).toBe(true);
    expect(JsonLdNodeSchema.safeParse(org).success).toBe(true);
    expect(site['@type']).toBe('WebSite');
    expect(org['@type']).toBe('Organization');
    expect(site.url).toBe(SITE.url);
    expect(JSON.stringify(site)).not.toContain('SearchAction');
  });

  it('url RELATIVA → falha no contrato (D62: só absoluta no JSON-LD)', () => {
    expect(() => websiteJsonLd({ siteName: SITE.name, url: '/mega-sena' })).toThrow(RangeError);
  });
});

describe('trilha (BreadcrumbList) e páginas', () => {
  it('BreadcrumbList com posições 1..N e itens absolutos, na ordem da trilha', () => {
    const bc = breadcrumbJsonLd([
      { name: 'Início', url: SITE.url },
      { name: 'Mega-Sena', url: `${SITE.url}/mega-sena` },
      { name: 'Concurso 3084', url: `${SITE.url}/mega-sena/concurso/3084` },
    ]);
    expect(JsonLdNodeSchema.safeParse(bc).success).toBe(true);
    expect(bc.itemListElement.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(bc.itemListElement[2]?.item).toBe(`${SITE.url}/mega-sena/concurso/3084`);
  });

  it('WebPage do concurso com isPartOf (substitui o Event — S1/S2 corrigidos)', () => {
    const page = webPageJsonLd({
      name: 'Mega-Sena 3084: resultado de 10/11/2026',
      url: `${SITE.url}/mega-sena/concurso/3084`,
      description: 'Dezenas 06 14 22 30 31 37 · rateio oficial da CAIXA',
      site: SITE,
    });
    expect(page['@type']).toBe('WebPage');
    expect(page.isPartOf).toEqual({ '@type': 'WebSite', name: SITE.name, url: SITE.url });
    expect(JsonLdNodeSchema.safeParse(page).success).toBe(true);
    expect(JSON.stringify(page)).not.toContain('Event');
    expect(JSON.stringify(page)).not.toContain('startDate');
  });

  it('CollectionPage do hub (D63) com isPartOf', () => {
    const page = collectionPageJsonLd({
      name: 'Resultado da Mega-Sena hoje — concurso 3084',
      url: `${SITE.url}/mega-sena`,
      description: 'Dezenas 06 14 22 30 31 37 · confira online grátis',
      site: SITE,
    });
    expect(page['@type']).toBe('CollectionPage');
    expect(JsonLdNodeSchema.safeParse(page).success).toBe(true);
  });

  it('ItemList do histórico p.1 com posições e URLs absolutas por concurso', () => {
    const list = itemListJsonLd([
      { name: 'Mega-Sena 3084', url: `${SITE.url}/mega-sena/concurso/3084` },
      { name: 'Mega-Sena 3083', url: `${SITE.url}/mega-sena/concurso/3083` },
    ]);
    expect(list.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(list.itemListElement[0]?.url).toBe(`${SITE.url}/mega-sena/concurso/3084`);
    expect(JsonLdNodeSchema.safeParse(list).success).toBe(true);
  });

  it('FAQPage só com FAQ REAL (1:1 com a página); sem FAQ não se chama o builder', () => {
    const faq = faqPageJsonLd([
      { question: 'Quando sai o resultado?', answer: 'Texto exibido na página.' },
    ]);
    expect(faq.mainEntity).toHaveLength(1);
    expect(faq.mainEntity[0]?.acceptedAnswer.text).toBe('Texto exibido na página.');
    expect(JsonLdNodeSchema.safeParse(faq).success).toBe(true);
  });

  it('D59: Event e Dataset são REJEITADOS pelo schema (nunca emitidos)', () => {
    expect(() =>
      assertJsonLdNode({
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: 'Sorteio',
        url: SITE.url,
      }),
    ).toThrow(RangeError);
    expect(() =>
      assertJsonLdNode({
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        name: 'Resultados',
        url: SITE.url,
      }),
    ).toThrow(RangeError);
  });

  it('BreadcrumbList vazio → falha (nada de trilha inventada)', () => {
    expect(() => breadcrumbJsonLd([])).toThrow(RangeError);
  });
});

describe('ESCAPE do JsonLd (docs/13 BAIXO-2, antecipado pela X4)', () => {
  const hostil = {
    question: 'FAQ <script>alert(1)</script> & "aspas" \u2028 linhas \u2029',
    answer: 'Resposta com & e <b>negrito</b> \u2028\u2029',
  } as const;

  it('serializeJsonLd escapa <, >, & , U+2028 e U+2029 (\\uXXXX)', () => {
    const faq = faqPageJsonLd([hostil]);
    const serialized = serializeJsonLd(faq);
    expect(serialized).not.toContain('<');
    expect(serialized).not.toContain('>');
    expect(serialized).not.toContain('&');
    expect(serialized).not.toContain('\u2028');
    expect(serialized).not.toContain('\u2029');
    expect(serialized).toContain('\\u003C');
    expect(serialized).toContain('\\u003E');
    expect(serialized).toContain('\\u0026');
    expect(serialized).toContain('\\u2028');
    expect(serialized).toContain('\\u2029');
  });

  it('round-trip: JSON.parse da saída escapada é IGUAL ao objeto de entrada', () => {
    const faq = faqPageJsonLd([hostil]);
    const reparsed = JSON.parse(serializeJsonLd(faq)) as unknown;
    expect(reparsed).toEqual(faq);
  });

  it('componente: <script type="application/ld+json"> com conteúdo escapado, sem HTML injection', () => {
    const faq = faqPageJsonLd([hostil]);
    const html = renderToStaticMarkup(<JsonLd node={faq} />);
    expect(html.startsWith('<script type="application/ld+json">')).toBe(true);
    expect(html.endsWith('</script>')).toBe(true);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('& ');
    expect(html).toContain('\\u003Cscript\\u003E');
    // array emite N nós:
    const html2 = renderToStaticMarkup(
      <JsonLd node={[websiteJsonLd({ siteName: SITE.name, url: SITE.url }), faq]} />,
    );
    expect((html2.match(/<script type="application\/ld\+json">/g) ?? []).length).toBe(2);
  });
});
