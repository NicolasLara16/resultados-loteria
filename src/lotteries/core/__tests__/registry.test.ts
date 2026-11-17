/**
 * Testes de contrato do registry (src/lotteries/core/registry.ts).
 *
 * Fusão C0: LotteryModule único (docs/00 §4 em types.ts) — metadados de
 * rota/tema obrigatórios, `rules`/`schema`/`adapt` opcionais até o C1.
 * NENHUMA regra de aposta e NENHUM dado de concurso neste ciclo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { LotteryModule } from '../types';
import { getById, getLottery, hasDataBlock, listAll, listEnabled, listWithData } from '../registry';

describe('registry (C0: metadados de rota/tema)', () => {
  it('listEnabled devolve Mega-Sena + Lotofácil + Quina (PRs D34 de habilitação)', () => {
    const enabled = listEnabled();
    expect(enabled.map((m) => m.id)).toEqual(['megasena', 'lotofacil', 'quina']);
    expect(enabled[0]?.slug).toBe('mega-sena');
    expect(enabled[0]?.name).toBe('Mega-Sena');
    expect(enabled[0]?.theme.token).toBe('lottery-mega-sena');
    expect(enabled[0]?.seo.title).toBe('Mega-Sena');
    expect(enabled[1]?.slug).toBe('lotofacil');
    expect(enabled[1]?.name).toBe('Lotofácil');
    expect(enabled[1]?.theme.token).toBe('lottery-lotofacil');
    expect(enabled[2]?.slug).toBe('quina');
    expect(enabled[2]?.name).toBe('Quina');
    expect(enabled[2]?.theme.token).toBe('lottery-quina');
  });

  it('Ciclo 3.1-B: as 4 modalidades têm bloco de dados (Quina e Lotofácil habilitadas neste ciclo)', () => {
    const comBloco = new Set(['megasena', 'lotofacil', 'quina', 'lotomania']);
    for (const lottery of listAll()) {
      expect(lottery.rules).toBeDefined();
      expect(lottery.rules?.id).toBe(lottery.id);
      expect(hasDataBlock(lottery)).toBe(comBloco.has(lottery.id));
      if (!comBloco.has(lottery.id)) {
        expect(lottery.schema).toBeUndefined();
        expect(lottery.adapt).toBeUndefined();
        expect(lottery.adaptCommunity).toBeUndefined();
        expect(lottery.drawSchema).toBeUndefined();
        expect(lottery.snapshotSchema).toBeUndefined();
        expect(lottery.assertConsistency).toBeUndefined();
      }
    }
    expect(listWithData().map((m) => m.id)).toEqual([
      'megasena',
      'lotofacil',
      'quina',
      'lotomania',
    ]);
    // Estado de habilitação (D34): a Lotomania CONTINUA desabilitada neste
    // ciclo (o estado da Lotofácil é do PR de habilitação dela, e a Quina já
    // passou pelo próprio PR).
    expect(getById('lotomania')?.enabled).toBe(false);
  });

  it('Ciclo 3.1-A: as 3 novas são configuradas pelo docs/12 §2.2', () => {
    const byId = new Map(listAll().map((m) => [m.id, m]));
    const lotofacil = byId.get('lotofacil');
    const quina = byId.get('quina');
    const lotomania = byId.get('lotomania');
    expect(lotofacil?.rules?.universe).toEqual({ min: 1, max: 25 });
    expect(lotofacil?.rules?.pick).toEqual({ min: 15, max: 20 });
    expect(lotofacil?.rules?.price.value).toBe(350);
    expect(quina?.rules?.universe).toEqual({ min: 1, max: 80 });
    expect(quina?.rules?.pick).toEqual({ min: 5, max: 15 });
    expect(quina?.rules?.price.value).toBe(300);
    expect(lotomania?.rules?.universe).toEqual({ min: 0, max: 99 }); // "00" = 0 (D13)
    expect(lotomania?.rules?.pick).toEqual({ min: 50, max: 50 });
    expect(lotomania?.rules?.price.value).toBe(300);
    // P14/P16 (fixtures 3.1-A): Lotomania tem 7 faixas (20–15 + 0 acertos).
    const hits = (lotomania?.rules?.prizeTiers ?? [])
      .filter((t) => t.kind === 'hits')
      .map((t) => (t.kind === 'hits' ? t.hits : null));
    expect(hits).toEqual([20, 19, 18, 17, 16, 15, 0]);
    expect(hits).toHaveLength(7);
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

  it('N5b: getById expõe o bloco de dados e o adapt despacha a fixture real da Lotofácil', () => {
    const mod = getById('lotofacil');
    expect(mod?.schema).toBeDefined();
    expect(mod?.adapt).toBeDefined();
    expect(mod?.adaptCommunity).toBeDefined();

    const dir = join(process.cwd(), 'tests', 'fixtures', 'lotofacil');
    const raw = JSON.parse(readFileSync(join(dir, '3826.caixa.json'), 'utf8')) as unknown;
    const meta = JSON.parse(readFileSync(join(dir, '3826.caixa.meta.json'), 'utf8')) as {
      fetchedAt: string;
    };
    const draw = mod!.adapt!(raw, {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil/3826',
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    expect(draw.lottery).toBe('lotofacil');
    expect(draw.contest).toBe(3826);
    expect(draw.numbers).toHaveLength(15);
  });

  it('N5b: getById expõe o bloco de dados e o adapt despacha a fixture real da Lotomania', () => {
    const mod = getById('lotomania');
    expect(mod?.schema).toBeDefined();
    expect(mod?.adapt).toBeDefined();
    expect(mod?.adaptCommunity).toBeDefined();

    const dir = join(process.cwd(), 'tests', 'fixtures', 'lotomania');
    const raw = JSON.parse(readFileSync(join(dir, '2997.caixa.json'), 'utf8')) as unknown;
    const meta = JSON.parse(readFileSync(join(dir, '2997.caixa.meta.json'), 'utf8')) as {
      fetchedAt: string;
    };
    const draw = mod!.adapt!(raw, {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotomania/2997',
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    expect(draw.lottery).toBe('lotomania');
    expect(draw.contest).toBe(2997);
    expect(draw.numbers).toHaveLength(20); // "00" → 0 (D13): universo 0..99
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
    // Ciclo 3.1-A: módulos DESABILITADOS também são encontráveis por getById
    // (uso interno: API/CLI filtram por `enabled`), mas NUNCA por getLottery:
    expect(getById('lotofacil')?.enabled).toBe(true); // habilitada no PR 2 do 3.1-5
    expect(getById('quina')?.enabled).toBe(true); // habilitada no PR 1 do 3.1-5
    expect(getById('lotomania')?.enabled).toBe(false);
    expect(getById('mega-sena')).toBeUndefined(); // id ≠ slug
    expect(getById('lotofácil')).toBeUndefined(); // sem normalização
  });

  it('modalidade não habilitada ou inexistente devolve undefined', () => {
    // Lotofácil e Quina estão habilitadas (PRs 1 e 2 do 3.1-5); Lotomania não.
    expect(getLottery('lotofacil')?.id).toBe('lotofacil');
    expect(getLottery('lotofácil')).toBeUndefined();
    expect(getLottery('lotomania')).toBeUndefined(); // próximo PR (D34)
    expect(getLottery('quina')?.id).toBe('quina');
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
