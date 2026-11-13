/**
 * Módulo da Quina (docs/12 §3, D32/D34): metadados de rota/tema + `rules`
 * (Ciclo 3.1-A). `enabled: false` (D34): a habilitação só ocorre no PR
 * completo (fixtures, schema/adapter, volante, E2E), na 3.1-5.
 *
 * Domínio puro: nada de Next/React e nada de `src/data/**`.
 */

import type { LotteryModule } from '../core/types';
import { quinaRules } from './rules';

export { quinaRules, validateBet, checkBet } from './rules';

/** Metadados + regras. O bloco de dados (`schema`/`adapt`/…) entra na 3.1-B. */
export const quinaModule: LotteryModule = {
  id: 'quina',
  slug: 'quina',
  name: 'Quina',
  enabled: false,
  theme: { token: 'lottery-quina' },
  seo: {
    title: 'Quina',
    description: 'Resultados e conferência de apostas da Quina, direto no navegador.',
  },
  rules: quinaRules,
};
