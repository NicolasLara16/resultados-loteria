import { buildE2eSnapshot } from '../support/build-e2e-snapshot';

/**
 * globalSetup do E2E (decisão B1; estendido no PR da Quina): gera snapshots
 * REAIS em .data-e2e/ com o mesmo store de produção — Mega 3080–3084 e
 * Quina 7164 (fixtures oficiais) — antes de subir o servidor com
 * DATA_DIR=.data-e2e.
 */
export default async function globalSetup() {
  await buildE2eSnapshot('.data-e2e');
}
