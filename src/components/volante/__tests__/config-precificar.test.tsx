import { describe, expect, it } from 'vitest';

import { dezenasDoVolante, eScaffold, getApresentacaoById, VOLANTE_MODALIDADES } from '../config';
import { jogosEquivalentes, precoEmCentavos } from '../precificar';
import { lotomaniaRules } from '@/lotteries/lotomania/rules';

/** Andaime das modalidades ainda sem `rules` no cliente (D42). */
function scaffold(id: string) {
  const cfg = getApresentacaoById(id);
  if (!cfg || !eScaffold(cfg)) throw new Error(`${id} não tem andaime de regras`);
  return cfg;
}

describe('config estrutural do volante (docs/11 §3.1 + docs/12 §2.2 + D42)', () => {
  it('tem as 8 modalidades do docs/11, na ordem do seletor', () => {
    expect(VOLANTE_MODALIDADES.map((m) => m.id)).toEqual([
      'megasena',
      'lotofacil',
      'quina',
      'lotomania',
      'duplasena',
      'timemania',
      'diadesorte',
      'maismilionaria',
    ]);
  });

  it('D42: a Quina é SÓ apresentação — regras vêm do rules.ts', () => {
    const quina = getApresentacaoById('quina')!;
    expect(quina).toEqual({
      id: 'quina',
      slug: 'quina',
      name: 'Quina',
      resumo: '5 a 15 dezenas de 01 a 80',
      grid: { rows: 8, cols: 10 },
      theme: { token: 'quina' },
    });
    expect(quina).not.toHaveProperty('universe');
    expect(quina).not.toHaveProperty('pick');
    expect(quina).not.toHaveProperty('gameSize');
    expect(quina).not.toHaveProperty('price');
    expect(eScaffold(quina)).toBe(false);
  });

  it('D42 (PR 2): a Lotofácil é SÓ apresentação — regras vêm do rules.ts', () => {
    const lotofacil = getApresentacaoById('lotofacil')!;
    expect(lotofacil).toEqual({
      id: 'lotofacil',
      slug: 'lotofacil',
      name: 'Lotofácil',
      resumo: '15 a 20 dezenas de 01 a 25',
      grid: { rows: 5, cols: 5 },
      theme: { token: 'lotofacil' },
    });
    expect(lotofacil).not.toHaveProperty('universe');
    expect(lotofacil).not.toHaveProperty('pick');
    expect(lotofacil).not.toHaveProperty('gameSize');
    expect(lotofacil).not.toHaveProperty('price');
    expect(eScaffold(lotofacil)).toBe(false);
  });

  it('D42 (PR 3): a Lotomania é SÓ apresentação — regras vêm do rules.ts', () => {
    const lotomania = getApresentacaoById('lotomania')!;
    expect(lotomania).toEqual({
      id: 'lotomania',
      slug: 'lotomania',
      name: 'Lotomania',
      resumo: '50 dezenas fixas de 00 a 99',
      grid: { rows: 10, cols: 10 },
      theme: { token: 'lotomania' },
    });
    expect(lotomania).not.toHaveProperty('universe');
    expect(lotomania).not.toHaveProperty('pick');
    expect(lotomania).not.toHaveProperty('gameSize');
    expect(lotomania).not.toHaveProperty('price');
    expect(eScaffold(lotomania)).toBe(false);
    // Fonte única (D42): o preço e os limites vivem no rules.ts versionado.
    expect(lotomaniaRules.price.value).toBe(300);
    expect(lotomaniaRules.pick).toEqual({ min: 50, max: 50 });
  });

  it('preços do ANDAIME vêm da tabela versionada (centavos, validFrom e sourceUrl)', () => {
    for (const id of ['megasena', 'duplasena', 'timemania', 'diadesorte', 'maismilionaria']) {
      const cfg = scaffold(id);
      expect(cfg.price.validFrom).toBe('2026-11-12');
      expect(cfg.price.sourceUrl).toContain('loterias.caixa.gov.br');
    }
    expect(scaffold('megasena').price.baseCents).toBe(600);
    expect(scaffold('duplasena').price.baseCents).toBe(300);
    expect(scaffold('timemania').price.baseCents).toBe(350);
    expect(scaffold('diadesorte').price.baseCents).toBe(250);
    expect(scaffold('maismilionaria').price.baseCents).toBe(600);
  });

  it('geometria e faixas do andaime batem com o docs/11 §3.1', () => {
    expect(getApresentacaoById('lotofacil')?.grid).toEqual({ rows: 5, cols: 5 });
    expect(getApresentacaoById('quina')?.grid).toEqual({ rows: 8, cols: 10 });
    expect(getApresentacaoById('lotomania')?.grid).toEqual({ rows: 10, cols: 10 });
    expect(scaffold('timemania').pick).toEqual({ min: 10, max: 10 });
    expect(scaffold('maismilionaria').extra).toEqual({
      kind: 'trevos',
      min: 2,
      max: 6,
      universe: { min: 1, max: 6 },
      label: 'Trevos da Sorte',
    });
  });

  it('Timemania está BLOQUEADA (F7/P15): sem lista de times inventada', () => {
    expect(getApresentacaoById('timemania')?.blocked?.reason).toBeTruthy();
  });

  it('a identidade cromática é por TOKEN CSS, nunca hex (parecer B4)', () => {
    for (const m of VOLANTE_MODALIDADES) {
      expect(m.theme.token).toMatch(/^[a-z-]+$/);
      expect(m).not.toHaveProperty('accent');
    }
  });

  it('as modalidades com andaime têm config completa (universe/grid/pick/price/theme)', () => {
    for (const m of VOLANTE_MODALIDADES) {
      if (m.blocked) continue;
      if (!eScaffold(m)) continue; // Quina e Lotofácil: fonte única = rules (D42)
      expect(m.universe.max).toBeGreaterThan(m.universe.min);
      expect(m.grid.cols).toBeGreaterThanOrEqual(5);
      expect(m.pick.min).toBeGreaterThan(0);
      expect(m.price.baseCents).toBeGreaterThan(0);
      expect(m.theme.token.length).toBeGreaterThan(0);
    }
  });

  it('dezenasDoVolante(universe): Lotomania põe o 00 no FIM (apresentação)', () => {
    const dezenas = dezenasDoVolante(lotomaniaRules.universe);
    expect(dezenas).toHaveLength(100);
    expect(dezenas[0]).toBe(1);
    expect(dezenas.at(-1)).toBe(0);
    expect(dezenasDoVolante(scaffold('megasena').universe).at(0)).toBe(1);
  });
});

describe('precificar PROVISÓRIO (docs/11 §4.1; substituído pelo countGames do N2)', () => {
  it('Mega: C(7,6)=7 jogos; 10 dezenas = 210 jogos × 600 centavos', () => {
    const mega = scaffold('megasena');
    expect(
      jogosEquivalentes(
        mega,
        Array.from({ length: 7 }, (_, i) => i + 1),
      ),
    ).toBe(7);
    expect(
      jogosEquivalentes(
        mega,
        Array.from({ length: 10 }, (_, i) => i + 1),
      ),
    ).toBe(210);
    expect(
      precoEmCentavos(
        mega,
        Array.from({ length: 10 }, (_, i) => i + 1),
      ),
    ).toBe(210 * 600);
  });

  it('Timemania: preço fixo (1 jogo) na quantidade fixa (a Lotomania saiu do andaime, D42)', () => {
    const timemania = scaffold('timemania');
    const dez = Array.from({ length: 10 }, (_, i) => i + 1);
    expect(jogosEquivalentes(timemania, dez)).toBe(1);
    expect(precoEmCentavos(timemania, dez)).toBe(350);
    // A Lotomania agora é conferida pelo motor via rules (countGames = 1).
    expect(lotomaniaRules.pick).toEqual({ min: 50, max: 50 });
  });

  it('+Milionária: C(n,6) × C(t,2) (7 dezenas + 3 trevos = 21 jogos)', () => {
    const mais = scaffold('maismilionaria');
    const sete = Array.from({ length: 7 }, (_, i) => i + 1);
    expect(jogosEquivalentes(mais, sete, 3)).toBe(21);
    expect(precoEmCentavos(mais, sete, 3)).toBe(21 * 600);
    expect(jogosEquivalentes(mais, sete, 2)).toBe(7);
  });

  it('incompleto ou fora da faixa: 0 jogos e 0 preço', () => {
    const mega = scaffold('megasena');
    expect(jogosEquivalentes(mega, [1, 2, 3])).toBe(0);
    expect(precoEmCentavos(mega, [1, 2, 3])).toBe(0);
    expect(
      jogosEquivalentes(
        mega,
        Array.from({ length: 21 }, (_, i) => i + 1),
      ),
    ).toBe(0);
    const mais = scaffold('maismilionaria');
    expect(
      jogosEquivalentes(
        mais,
        Array.from({ length: 6 }, (_, i) => i + 1),
        1,
      ),
    ).toBe(0);
  });
});
