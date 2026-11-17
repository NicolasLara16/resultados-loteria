import { describe, expect, it } from 'vitest';

import { getRulesForClient } from '../rules-client';
import { megaSenaRules } from '@/lotteries/megasena/rules';
import { quinaRules } from '@/lotteries/quina/rules';
import { lotofacilRules } from '@/lotteries/lotofacil/rules';

/**
 * D42 / docs/15 §8.1: as regras no cliente são a fonte única do volante.
 * A Quina entra no PR 1 e a Lotofácil no PR 2 (D34).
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

  it('Lotofácil mapeada somente para o rules puro (PR 2 do 3.1-5)', () => {
    const rules = getRulesForClient('lotofacil');
    expect(rules).toBe(lotofacilRules);
    expect(rules?.universe).toEqual({ min: 1, max: 25 });
    expect(rules?.pick).toEqual({ min: 15, max: 20 });
    expect(rules?.price.value).toBe(350);
    expect(rules?.price.validFrom).toBe('2026-11-12');
    expect(rules?.prizeTiers.map((t) => t.label)).toEqual([
      '15 acertos',
      '14 acertos',
      '13 acertos',
      '12 acertos',
      '11 acertos',
    ]);
  });
});
