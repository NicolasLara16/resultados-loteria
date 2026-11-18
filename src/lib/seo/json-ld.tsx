/**
 * Componente `JsonLd` (docs/18 §1.6; etapa B) — injeta os builders de
 * `jsonld.ts` como `<script type="application/ld+json">`. Um script POR NÓ;
 * array emite N scripts na ordem.
 *
 * ESCAPE OBRIGATÓRIO (docs/13 BAIXO-2, antecipado pela X4 do docs/18 §8.4):
 * `JSON.stringify` NÃO escapa `<`, `>` nem `&` (vetor de `</script>` e de
 * HTML injection) e não escapa U+2028/U+2029 (quebra de script em JS).
 * Antes de injetar, `serializeJsonLd` troca cada um pela forma `\uXXXX` —
 * JSON equivalente, seguro dentro de `<script>`.
 *
 * Componente de SERVIDOR (sem `'use client'`, sem estado): as páginas da
 * etapa D importam. Nada de terceiros (D21).
 */

import type { ReactElement } from 'react';

import type { JsonLdNode } from './jsonld';

/**
 * Serializa o nó JSON-LD com `<`, `>`, `&`, U+2028 e U+2029 escapados
 * (`\u003C`, `\u003E`, `\u0026`, `\u2028`, `\u2029`). A saída reparseada
 * por `JSON.parse` é IGUAL ao objeto de entrada (o escape é de EXIBIÇÃO).
 */
export function serializeJsonLd(node: JsonLdNode): string {
  return JSON.stringify(node)
    .replace(/</g, '\\u003C')
    .replace(/>/g, '\\u003E')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Um script por nó; array emite N nós na ordem. */
export function JsonLd({ node }: { node: JsonLdNode | readonly JsonLdNode[] }): ReactElement {
  const nodes = Array.isArray(node) ? node : [node];
  return (
    <>
      {nodes.map((n, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(n) }}
        />
      ))}
    </>
  );
}
