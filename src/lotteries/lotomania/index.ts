/**
 * Módulo da Lotomania (docs/12 §3, D32/D34): metadados de rota/tema +
 * `rules` + `mirrorBet` (Ciclo 3.1-A). `enabled: false` (D34): a habilitação
 * só ocorre no PR completo (fixtures, schema/adapter, volante, E2E), na
 * 3.1-5.
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { LotteryModule } from '../core/types';
import { lotomaniaRules } from './rules';

export { lotomaniaRules, mirrorBet, validateBet, checkBet } from './rules';

/** Metadados + regras. O bloco de dados (`schema`/`adapt`/…) entra na 3.1-B. */
export const lotomaniaModule: LotteryModule = {
  id: 'lotomania',
  slug: 'lotomania',
  name: 'Lotomania',
  enabled: false,
  theme: { token: 'lottery-lotomania' },
  seo: {
    title: 'Lotomania',
    description: 'Resultados e conferência de apostas da Lotomania, direto no navegador.',
  },
  rules: lotomaniaRules,
};
