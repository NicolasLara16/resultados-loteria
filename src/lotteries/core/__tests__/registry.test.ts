/**
 * Testes de contrato do registry (src/lotteries/core/registry.ts).
 *
 * Fusão C0: LotteryModule único (docs/00 §4 em types.ts) — metadados de
 * rota/tema obrigatórios, `rules`/`schema`/`adapt` opcionais até o C1.
 * NENHUMA regra de aposta e NENHUM dado de concurso neste ciclo.
 */
import { describe, expect, it } from 'vitest';

import type { LotteryModule } from '../types';
import { getById, getLottery, listAll, listEnabled } from '../registry';

describe('registry (C0: metadados de rota/tema)', () => {
  it('listEnabled devolve apenas a Mega-Sena (única habilitada no C0)', () => {
    const enabled = listEnabled();
    expect(enabled.map((m) => m.id)).toEqual(['megasena']);
    expect(enabled[0]?.slug).toBe('mega-sena');
    expect(enabled[0]?.name).toBe('Mega-Sena');
    expect(enabled[0]?.theme.token).toBe('lottery-mega-sena');
    expect(enabled[0]?.seo.title).toBe('Mega-Sena');
  });

  it('nenhuma regra de aposta fora da Mega-Sena (C1 em curso)', () => {
    // Fase 02 (C1/L2-L3): a Mega-Sena já é um módulo completo; este teste
    // documenta o estado e o próximo teste valida a invariante R4.
    for (const lottery of listAll()) {
      if (lottery.id === 'megasena') continue;
      expect(lottery.rules).toBeUndefined();
      expect(lottery.schema).toBeUndefined();
      expect(lottery.adapt).toBeUndefined();
    }
  });

  it('R4 (docs/12 §3): enabled ⇒ bloco de dados completo (D32) e rules.id === id', () => {
    for (const lottery of listAll()) {
      if (!lottery.enabled) continue;
      expect(lottery.rules).toBeDefined();
      expect(lottery.schema).toBeDefined();
      expect(lottery.adapt).toBeDefined();
      expect(lottery.adaptCommunity).toBeDefined();
      expect(lottery.drawSchema).toBeDefined();
      expect(lottery.snapshotSchema).toBeDefined();
      expect(lottery.assertConsistency).toBeDefined();
      expect(lottery.rules?.id).toBe(lottery.id);
    }
  });

  it('R2: getLottery casa SOMENTE pelo slug de URL exato', () => {
    expect(getLottery('mega-sena')?.id).toBe('megasena');
    expect(getLottery('mega-sena')?.name).toBe('Mega-Sena');
    // Variações NÃO casam: evitam 200 duplicado sem canonical (R2/SEO).
    expect(getLottery('MEGA-SENA')).toBeUndefined(); // caixa
    expect(getLottery('/megasena')).toBeUndefined(); // prefixo/barra
    expect(getLottery(' mega-sena ')).toBeUndefined(); // trim proibido
    expect(getLottery('mega-sena ')).toBeUndefined();
    expect(getLottery(' mega-sena')).toBeUndefined();
    expect(getLottery('megasena')).toBeUndefined(); // id não é slug (use getById)
  });

  it('R2: getById é a busca por id canônico, separada de getLottery', () => {
    expect(getById('megasena')?.slug).toBe('mega-sena');
    expect(getById('MEGA-SENA')).toBeUndefined(); // id também é exato
    expect(getById('lotofacil')).toBeUndefined();
    expect(getById('mega-sena')).toBeUndefined(); // id ≠ slug
  });

  it('modalidade não habilitada ou inexistente devolve undefined', () => {
    expect(getLottery('lotofacil')).toBeUndefined();
    expect(getLottery('lotofácil')).toBeUndefined();
    expect(getLottery('quina')).toBeUndefined();
    expect(getLottery('')).toBeUndefined();
  });

  it('R3: listAll devolve cópia readonly e MODULES é congelado', () => {
    const frozen = listAll()[0];
    expect(Object.isFrozen(frozen)).toBe(true);
    const before = listAll().length;
    expect(listAll()).not.toBe(listAll()); // cada chamada devolve cópia nova
    const copy = listAll() as LotteryModule[];
    copy.pop();
    expect(listAll()).toHaveLength(before); // registro intacto
  });

  it('slug e id são únicos e coerentes (invariante pós-fusão)', () => {
    const seenSlug = new Set<string>();
    const seenId = new Set<string>();
    for (const lottery of listAll()) {
      expect(seenSlug.has(lottery.slug)).toBe(false);
      expect(seenId.has(lottery.id)).toBe(false);
      seenSlug.add(lottery.slug);
      seenId.add(lottery.id);
    }
  });

  // R4: era `it.todo` no C0 (Mega-Sena enabled só com metadados de rota).
  // Na Fase 02 (L2-L3) a Mega-Sena virou módulo COMPLETO, então a invariante
  // é testada de verdade logo acima ("R4 (docs/09 §0)").
});
