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

  it('nenhum módulo tem rules/schema/adapt ainda (regras chegam no C1)', () => {
    for (const lottery of listAll()) {
      expect(lottery.rules).toBeUndefined();
      expect(lottery.schema).toBeUndefined();
      expect(lottery.adapt).toBeUndefined();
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

  // R4 (pendente do C1): quando um módulo estiver enabled, ele DEVE ter
  // rules, schema e adapt presentes e rules.id === id.
  // Motivo do TODO: no C0 a Mega-Sena está enabled com SOMENTE metadados de
  // rota (exigido pelo E2E de /mega-sena/conferir); rules/schema/adapt chegam
  // no C1 (docs/05), quando a conferência for implementada. Guarda de tipo
  // completa em types.ts (LotteryModule) + este teste:
  it.todo(
    'C1: enabled => rules, schema e adapt presentes e rules.id === id ' +
      '(bloqueado: no C0 a Mega-Sena é enabled só com metadados de rota)',
  );
});
