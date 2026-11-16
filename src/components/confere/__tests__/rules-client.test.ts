import { describe, expect, it } from 'vitest';

import { getRulesForClient } from '../rules-client';
import { megaSenaRules } from '@/lotteries/megasena/rules';
import { quinaRules } from '@/lotteries/quina/rules';

/**
 * D42 / docs/15 §8.1: as regras no cliente são a fonte única do volante.
 * A Quina entra neste PR; a Lotofácil só no PR seguinte (D34).
 */
describe('rules-client (fonte única de regras no conferidor)', () => {
  it('Mega-Sena continua mapeada (regressão)', () => {
    expect(getRulesForClient('megasena')).toBe(megaSenaRules);
  });

  it('Quina mapeada somente para o rules puro', () => {
    const rules = getRulesForClient('quina');
    expect(rules).toBe(quinaRules);
    expect(rules?.universe).toEqual({ min: 1, max: 80 });
    expect(rules?.pick).toEqual({ min: 5, max: 15 });
    expect(rules?.price.value).toBe(300);
    expect(rules?.prizeTiers.map((t) => t.label)).toEqual(['Quina', 'Quadra', 'Terno', 'Duque']);
  });

  it('Lotofácil ainda NÃO está no cliente (próximo PR)', () => {
    expect(getRulesForClient('lotofacil')).toBeUndefined();
  });
});
