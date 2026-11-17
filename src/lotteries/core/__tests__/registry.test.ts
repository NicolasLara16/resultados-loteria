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

import type { LotteryModule, TierRule } from '../types';
import { getById, getLottery, hasDataBlock, listAll, listEnabled, listWithData } from '../registry';

describe('registry (C0: metadados de rota/tema)', () => {
  it('listEnabled devolve Mega-Sena + Lotofácil + Quina + Lotomania (PRs D34 de habilitação)', () => {
    const enabled = listEnabled();
    expect(enabled.map((m) => m.id)).toEqual(['megasena', 'lotofacil', 'quina', 'lotomania']);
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
    expect(enabled[3]?.slug).toBe('lotomania');
    expect(enabled[3]?.name).toBe('Lotomania');
    expect(enabled[3]?.theme.token).toBe('lottery-lotomania');
  });

  it('Ciclo 3.1-B/3.2-3: as 7 modalidades registradas têm bloco de dados', () => {
    const comBloco = new Set([
      'megasena',
      'lotofacil',
      'quina',
      'lotomania',
      'duplasena',
      'timemania',
      'diadesorte',
    ]);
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
      'duplasena',
      'timemania',
      'diadesorte',
    ]);
    // Estado de habilitação (D34): a Lotomania foi HABILITADA no PR 3 do
    // 3.1-5 (o estado da Lotofácil é do PR de habilitação dela, e a Quina já
    // passou pelo próprio PR); as 3 do 3.2 seguem desabilitadas até o 3.2-5.
    expect(getById('lotomania')?.enabled).toBe(true);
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

  it('Ciclo 3.2-3: as 3 novas têm bloco de dados completo e seguem enabled:false (D34)', () => {
    const comBloco = ['duplasena', 'timemania', 'diadesorte'] as const;
    const byId = new Map(listAll().map((m) => [m.id, m]));
    for (const id of comBloco) {
      const mod = byId.get(id);
      expect(mod, id).toBeDefined();
      expect(mod?.enabled).toBe(false); // D34: habilitação só no PR completo (3.2-5)
      expect(mod?.rules?.id).toBe(id);
      expect(hasDataBlock(mod!)).toBe(true);
      expect(mod?.schema).toBeDefined();
      expect(mod?.adapt).toBeDefined();
      expect(mod?.adaptCommunity).toBeDefined();
      expect(mod?.drawSchema).toBeDefined();
      expect(mod?.snapshotSchema).toBeDefined();
      expect(mod?.assertConsistency).toBeDefined();
      // getLottery (rotas públicas) NUNCA devolve módulo desabilitado:
      expect(getLottery(mod!.slug)).toBeUndefined();
    }
  });

  it('Ciclo 3.2-1: configuração das 3 novas pelo docs/12 §2.2', () => {
    const byId = new Map(listAll().map((m) => [m.id, m]));
    const dupla = byId.get('duplasena');
    const time = byId.get('timemania');
    const dia = byId.get('diadesorte');
    // Dupla Sena: universo 1–50, aposta 6–15, faixas por sorteio (draw 1 e 2).
    expect(dupla?.rules?.universe).toEqual({ min: 1, max: 50 });
    expect(dupla?.rules?.pick).toEqual({ min: 6, max: 15 });
    expect(dupla?.rules?.price.value).toBe(300);
    expect(
      dupla?.rules?.prizeTiers.filter(
        (t): t is Extract<TierRule, { kind: 'hits' }> => t.kind === 'hits',
      ),
    ).toHaveLength(8);
    expect(
      dupla?.rules?.prizeTiers.filter(
        (t): t is Extract<TierRule, { kind: 'hits' }> => t.kind === 'hits' && t.draw === 1,
      ),
    ).toHaveLength(4);
    expect(
      dupla?.rules?.prizeTiers.filter(
        (t): t is Extract<TierRule, { kind: 'hits' }> => t.kind === 'hits' && t.draw === 2,
      ),
    ).toHaveLength(4);
    // Timemania: aposta fixa 10–10, sorteio 7, extra team 1–80 obrigatório.
    expect(time?.rules?.pick).toEqual({ min: 10, max: 10 });
    expect(time?.rules?.drawSize).toBe(7);
    expect(time?.rules?.price.value).toBe(350);
    expect(time?.rules?.extra?.kind).toBe('team');
    // Dia de Sorte: universo 1–31, aposta 7–15, extra month 1–12 obrigatório.
    expect(dia?.rules?.universe).toEqual({ min: 1, max: 31 });
    expect(dia?.rules?.pick).toEqual({ min: 7, max: 15 });
    expect(dia?.rules?.price.value).toBe(250);
    expect(dia?.rules?.extra?.kind).toBe('month');
    expect(dia?.rules?.extra?.universe).toEqual({ min: 1, max: 12 });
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

  it('3.2-3: getById expõe o bloco de dados e o adapt despacha a fixture real da Dupla Sena', () => {
    const mod = getById('duplasena');
    expect(mod?.schema).toBeDefined();
    expect(mod?.adapt).toBeDefined();
    expect(mod?.adaptCommunity).toBeDefined();

    const dir = join(process.cwd(), 'tests', 'fixtures', 'duplasena');
    const raw = JSON.parse(readFileSync(join(dir, '3030.caixa.json'), 'utf8')) as unknown;
    const meta = JSON.parse(readFileSync(join(dir, '3030.caixa.meta.json'), 'utf8')) as {
      fetchedAt: string;
    };
    const draw = mod!.adapt!(raw, {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/duplasena/3030',
      fetchedAt: meta.fetchedAt,
      verifiedOfficial: true,
    });
    expect(draw.lottery).toBe('duplasena');
    expect(draw.contest).toBe(3030);
    expect(draw.numbers).toHaveLength(6);
    expect(draw.secondNumbers).toHaveLength(6); // 2º sorteio fail-closed (P16)
  });

  it('3.2-3: getById despacha as fixtures reais da Timemania e da Dia de Sorte', () => {
    const time = getById('timemania');
    const rawTime = JSON.parse(
      readFileSync(
        join(process.cwd(), 'tests', 'fixtures', 'timemania', '2466.caixa.json'),
        'utf8',
      ),
    ) as unknown;
    const drawTime = time!.adapt!(rawTime, {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/timemania/2466',
      fetchedAt: '2026-11-17T10:07:20-03:00',
      verifiedOfficial: true,
    });
    expect(drawTime.lottery).toBe('timemania');
    expect(drawTime.contest).toBe(2466);
    expect(drawTime.numbers).toHaveLength(7);
    // P15/F7: time como rótulo normalizado, id 0 = sentinela "sem mapeamento".
    expect(drawTime.extra).toEqual({ kind: 'team', id: 0, label: 'GUARANI /SP' });

    const dia = getById('diadesorte');
    const rawDia = JSON.parse(
      readFileSync(
        join(process.cwd(), 'tests', 'fixtures', 'diadesorte', '1344.caixa.json'),
        'utf8',
      ),
    ) as unknown;
    const drawDia = dia!.adapt!(rawDia, {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/diadesorte/1344',
      fetchedAt: '2026-11-17T10:08:00-03:00',
      verifiedOfficial: true,
    });
    expect(drawDia.lottery).toBe('diadesorte');
    expect(drawDia.contest).toBe(1344);
    expect(drawDia.numbers).toHaveLength(7);
    expect(drawDia.extra).toEqual({ kind: 'month', id: 3, label: 'Março' }); // D15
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
    expect(getById('lotomania')?.enabled).toBe(true); // habilitada no PR 3 do 3.1-5
    expect(getById('duplasena')?.enabled).toBe(false); // próxima do ciclo (D34)
    expect(getById('mega-sena')).toBeUndefined(); // id ≠ slug
    expect(getById('lotofácil')).toBeUndefined(); // sem normalização
  });

  it('modalidade não habilitada ou inexistente devolve undefined', () => {
    // Lotofácil, Quina e Lotomania estão habilitadas (PRs 1–3 do 3.1-5);
    // Dupla Sena, Timemania, Dia de Sorte e +Milionária ainda não (D34).
    expect(getLottery('lotofacil')?.id).toBe('lotofacil');
    expect(getLottery('lotofácil')).toBeUndefined();
    expect(getLottery('lotomania')?.id).toBe('lotomania'); // PR 3 do 3.1-5
    expect(getLottery('quina')?.id).toBe('quina');
    expect(getLottery('dupla-sena')).toBeUndefined(); // próxima do ciclo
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
