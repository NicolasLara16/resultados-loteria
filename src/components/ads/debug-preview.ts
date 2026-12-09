/**
 * M-1 (docs/13 "M auditoria final"): o `debugLayoutPreview` NUNCA pode
 * ligar em produção REAL. O E2E do momento B (tests/e2e/anuncios.spec.ts)
 * roda um build de `NODE_ENV=production` com `ADS_DEBUG_LAYOUT=1` e precisa
 * do preview — então a guarda NÃO olha `NODE_ENV`; ela exige DUAS envs:
 *
 * - `ADS_DEBUG_LAYOUT=1` (intenção de preview); E
 * - `ADS_DEBUG_E2E_BUILD=1` (segunda chave, só de infraestrutura de teste).
 *
 * O Dockerfile/deploy nunca define `ADS_DEBUG_E2E_BUILD` — se `ADS_DEBUG_LAYOUT=1`
 * vazar ao runtime de produção sozinho, o preview fica DESLIGADO (zero
 * `data-ad-` no HTML, D66). O runner de E2E repassa a segunda chave ao
 * servidor (`playwright.config.ts`).
 *
 * Puro e injetável (`env`) para os testes unitários.
 */

export interface AdsDebugEnv {
  readonly [key: string]: string | undefined;
}

/** `true` só com as DUAS envs de teste; produção real nunca liga. */
export function debugLayoutPreviewEnabled(env: AdsDebugEnv = process.env): boolean {
  return env.ADS_DEBUG_LAYOUT === '1' && env.ADS_DEBUG_E2E_BUILD === '1';
}
