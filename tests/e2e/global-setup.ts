import { buildE2eSnapshot } from '../support/build-e2e-snapshot';

/**
 * globalSetup do E2E (decisão B1): gera um snapshot REAL em .data-e2e/ com o
 * mesmo store de produção (fixtures oficiais 3080–3084, docs/09 §8) antes de
 * subir o servidor com DATA_DIR=.data-e2e.
 */
export default async function globalSetup() {
  await buildE2eSnapshot('.data-e2e');
}
