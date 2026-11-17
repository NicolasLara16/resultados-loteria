import { buildE2eSnapshot } from '../support/build-e2e-snapshot';

/**
 * globalSetup do E2E (decisão B1; estendido no PR da Quina, no PR da
 * Lotofácil e no PR da Lotomania): gera snapshots REAIS em .data-e2e/ com o
 * mesmo store de produção — Mega 3080–3084, Quina 7164, Lotofácil 3826 e
 * Lotomania 2997 (fixtures oficiais) — antes de subir o servidor com
 * DATA_DIR=.data-e2e.
 */
export default async function globalSetup() {
  await buildE2eSnapshot('.data-e2e');
}
