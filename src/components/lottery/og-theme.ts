/**
 * Cor da modalidade para a imagem OG (Etapa F; docs/18 §1.7, D60).
 *
 * Fonte ÚNICA da paleta: `src/styles/tokens.css` (docs/11 §2.2 — é PROIBIDO
 * manter hex de modalidade em TypeScript). Este helper lê o CSS e extrai o
 * token claro `--semantic-lottery-<id>`. Puro e testável sem fs.
 */

/** Extrai `--semantic-lottery-<slug>` do tokens.css (light) — o CSS indexa
 *  por SLUG (`mega-sena`), não por id (docs/11 §2.2). */
export function corDaModalidade(tokensCss: string, slug: string): string | undefined {
  if (!/^[a-z0-9-]+$/.test(slug)) return undefined;
  const re = new RegExp(`--semantic-lottery-${slug}\\s*:\\s*(#[0-9a-fA-F]{3,8})\\s*;`);
  return re.exec(tokensCss)?.[1];
}
