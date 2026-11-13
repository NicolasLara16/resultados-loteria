/**
 * Hosts externos PERMITIDOS para a ingestão (docs/00 D11, docs/08 M1/B5).
 * Ficam fixos no código e nunca vêm de variável de ambiente, query ou input.
 * Só a CLI de ingestão (C1) usa este módulo; nenhum código de cliente o importa.
 */
export const ALLOWED_SOURCES = Object.freeze({
  caixaPrimary: 'https://servicebus2.caixa.gov.br/portaldeloterias/api',
  caixaSecondary: 'https://servicebus3.caixa.gov.br/portaldeloterias/api',
  communityLoteriasApi: 'https://loteriascaixa-api.herokuapp.com/api',
  communityGuidi: 'https://api.guidi.dev.br/loteria',
} as const);

export type SourceId = keyof typeof ALLOWED_SOURCES;

export const ALLOWED_HOSTNAMES: ReadonlySet<string> = new Set(
  Object.values(ALLOWED_SOURCES).map((base) => new URL(base).hostname),
);
