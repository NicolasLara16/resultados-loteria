import { describe, expect, it } from 'vitest';

import { getMirrorForClient, getRulesForClient } from '../rules-client';
import { megaSenaRules } from '@/lotteries/megasena/rules';
import { quinaRules } from '@/lotteries/quina/rules';
import { lotofacilRules } from '@/lotteries/lotofacil/rules';
import { lotomaniaRules } from '@/lotteries/lotomania/rules';

/**
 * D42 / docs/15 §8.1: as regras no cliente são a fonte única do volante.
 * A Quina entra no PR 1, a Lotofácil no PR 2 e a Lotomania no PR 3 (D34).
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

  it('Lotomania mapeada somente para o rules puro (PR 3 do 3.1-5)', () => {
    const rules = getRulesForClient('lotomania');
    expect(rules).toBe(lotomaniaRules);
    expect(rules?.universe).toEqual({ min: 0, max: 99 }); // "00" = 0 (D13)
    expect(rules?.pick).toEqual({ min: 50, max: 50 });
    expect(rules?.price.value).toBe(300);
    expect(rules?.price.validFrom).toBe('2026-11-12');
    // P14/P16: 7 faixas, INCLUINDO o zerado (docs/12 §2.5).
    expect(rules?.prizeTiers.map((t) => t.label)).toEqual([
      '20 acertos',
      '19 acertos',
      '18 acertos',
      '17 acertos',
      '16 acertos',
      '15 acertos',
      '0 acertos',
    ]);
  });

  it('getMirrorForClient: espelho SÓ na Lotomania (função pura do rules, docs/12 §2.5)', () => {
    const espelhar = getMirrorForClient('lotomania');
    expect(espelhar).toBeDefined();
    // Complemento de 0..99: 01..50 marcadas → as outras 50, incluindo o "00".
    const espelho = espelhar!({ numbers: Array.from({ length: 50 }, (_, i) => i + 1) });
    expect(espelho.numbers).toHaveLength(50);
    expect(espelho.numbers).toContain(0);
    expect(espelho.numbers).not.toContain(1);
    expect(espelho.numbers).toContain(99);
    // Nas demais modalidades: undefined (a UI não calcula espelho por conta própria).
    for (const id of ['megasena', 'quina', 'lotofacil'] as const) {
      expect(getMirrorForClient(id)).toBeUndefined();
    }
  });
});
