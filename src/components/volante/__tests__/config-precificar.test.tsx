import { describe, expect, it } from 'vitest';

import { dezenasDoVolante, VOLANTE_MODALIDADES } from '../config';
import { jogosEquivalentes, precoEmCentavos } from '../precificar';

describe('config estrutural do volante (docs/11 §3.1 + docs/12 §2.2)', () => {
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

  it('preços vêm da tabela versionada (centavos, validFrom e sourceUrl oficial)', () => {
    const porId = new Map(VOLANTE_MODALIDADES.map((m) => [m.id, m]));
    expect(porId.get('megasena')?.price).toEqual({
      baseCents: 600,
      validFrom: '2026-11-12',
      sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/megasena',
    });
    expect(porId.get('lotofacil')?.price.baseCents).toBe(350);
    expect(porId.get('quina')?.price.baseCents).toBe(300);
    expect(porId.get('lotomania')?.price.baseCents).toBe(300);
    expect(porId.get('duplasena')?.price.baseCents).toBe(300);
    expect(porId.get('timemania')?.price.baseCents).toBe(350);
    expect(porId.get('diadesorte')?.price.baseCents).toBe(250);
    expect(porId.get('maismilionaria')?.price.baseCents).toBe(600);
    for (const m of VOLANTE_MODALIDADES) {
      expect(m.price.validFrom).toBe('2026-11-12');
      expect(m.price.sourceUrl).toContain('loterias.caixa.gov.br');
    }
  });

  it('geometria e faixas batem com o docs/11 §3.1', () => {
    const porId = new Map(VOLANTE_MODALIDADES.map((m) => [m.id, m]));
    expect(porId.get('lotofacil')?.grid).toEqual({ rows: 5, cols: 5 });
    expect(porId.get('quina')?.grid).toEqual({ rows: 8, cols: 10 });
    expect(porId.get('lotomania')?.pick).toEqual({ min: 50, max: 50 });
    expect(porId.get('timemania')?.pick).toEqual({ min: 10, max: 10 });
    expect(porId.get('maismilionaria')?.extra).toEqual({
      kind: 'trevos',
      min: 2,
      max: 6,
      universe: { min: 1, max: 6 },
      label: 'Trevos da Sorte',
    });
  });

  it('Timemania está BLOQUEADA (F7/P15): sem lista de times inventada', () => {
    const timemania = VOLANTE_MODALIDADES.find((m) => m.id === 'timemania');
    expect(timemania?.blocked?.reason).toBeTruthy();
  });

  it('a identidade cromática é por TOKEN CSS, nunca hex (parecer B4)', () => {
    for (const m of VOLANTE_MODALIDADES) {
      expect(m.theme.token).toMatch(/^[a-z-]+$/);
      expect(m).not.toHaveProperty('accent');
    }
  });

  it('as 7 não bloqueadas têm config completa (universe/grid/pick/price/theme)', () => {
    for (const m of VOLANTE_MODALIDADES) {
      if (m.blocked) continue;
      expect(m.universe.max).toBeGreaterThan(m.universe.min);
      expect(m.grid.cols).toBeGreaterThanOrEqual(5);
      expect(m.pick.min).toBeGreaterThan(0);
      expect(m.price.baseCents).toBeGreaterThan(0);
      expect(m.theme.token.length).toBeGreaterThan(0);
    }
  });

  it('dezenasDoVolante: Lotomania põe o 00 no FIM (apresentação, docs/12 §2.5)', () => {
    const lotomania = VOLANTE_MODALIDADES.find((m) => m.id === 'lotomania');
    const dezenas = dezenasDoVolante(lotomania!);
    expect(dezenas).toHaveLength(100);
    expect(dezenas[0]).toBe(1);
    expect(dezenas.at(-1)).toBe(0);
    const mega = VOLANTE_MODALIDADES.find((m) => m.id === 'megasena');
    expect(dezenasDoVolante(mega!).at(0)).toBe(1);
  });
});

describe('precificar PROVISÓRIO (docs/11 §4.1; substituído pelo countGames do N2)', () => {
  const porId = new Map(VOLANTE_MODALIDADES.map((m) => [m.id, m]));

  it('Mega: C(7,6)=7 jogos; 10 dezenas = 210 jogos × 600 centavos', () => {
    const mega = porId.get('megasena')!;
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

  it('Lotofácil: C(16,15)=16 jogos × 350 centavos', () => {
    const lotofacil = porId.get('lotofacil')!;
    expect(
      jogosEquivalentes(
        lotofacil,
        Array.from({ length: 16 }, (_, i) => i + 1),
      ),
    ).toBe(16);
    expect(
      precoEmCentavos(
        lotofacil,
        Array.from({ length: 16 }, (_, i) => i + 1),
      ),
    ).toBe(16 * 350);
  });

  it('Lotomania e Timemania: preço fixo (1 jogo) na quantidade fixa', () => {
    const lotomania = porId.get('lotomania')!;
    const cinquenta = Array.from({ length: 50 }, (_, i) => i);
    expect(jogosEquivalentes(lotomania, cinquenta)).toBe(1);
    expect(precoEmCentavos(lotomania, cinquenta)).toBe(300);
  });

  it('+Milionária: C(n,6) × C(t,2) (7 dezenas + 3 trevos = 21 jogos = R$ 126,00)', () => {
    const mais = porId.get('maismilionaria')!;
    const sete = Array.from({ length: 7 }, (_, i) => i + 1);
    expect(jogosEquivalentes(mais, sete, 3)).toBe(21);
    expect(precoEmCentavos(mais, sete, 3)).toBe(21 * 600);
    expect(jogosEquivalentes(mais, sete, 2)).toBe(7);
  });

  it('incompleto ou fora da faixa: 0 jogos e 0 preço (UI exibe estado incompleto)', () => {
    const mega = porId.get('megasena')!;
    expect(jogosEquivalentes(mega, [1, 2, 3])).toBe(0);
    expect(precoEmCentavos(mega, [1, 2, 3])).toBe(0);
    expect(
      jogosEquivalentes(
        mega,
        Array.from({ length: 21 }, (_, i) => i + 1),
      ),
    ).toBe(0);
    const mais = porId.get('maismilionaria')!;
    // trevos insuficientes (1 < 2): nenhum jogo é cobrado (docs/12 §9.1).
    expect(
      jogosEquivalentes(
        mais,
        Array.from({ length: 6 }, (_, i) => i + 1),
        1,
      ),
    ).toBe(0);
  });
});
