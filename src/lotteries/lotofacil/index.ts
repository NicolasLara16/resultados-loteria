/**
 * Módulo da Lotofácil (docs/12 §3, D32/D34): metadados de rota/tema +
 * `rules` (Ciclo 3.1-A). `enabled: false` (D34): a habilitação só ocorre no
 * PR completo (fixtures, schema/adapter, volante, E2E), na 3.1-5.
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { LotteryModule } from '../core/types';
import { lotofacilRules } from './rules';

export { lotofacilRules, validateBet, checkBet } from './rules';

/** Metadados + regras. O bloco de dados (`schema`/`adapt`/…) entra na 3.1-B. */
export const lotofacilModule: LotteryModule = {
  id: 'lotofacil',
  slug: 'lotofacil',
  name: 'Lotofácil',
  enabled: false,
  theme: { token: 'lottery-lotofacil' },
  seo: {
    title: 'Lotofácil',
    description: 'Resultados e conferência de apostas da Lotofácil, direto no navegador.',
  },
  rules: lotofacilRules,
};
