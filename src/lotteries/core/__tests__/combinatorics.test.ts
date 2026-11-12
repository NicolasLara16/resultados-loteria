/**
 * Testes de combinatorics.ts (domÃ­nio puro â€” sem dados de concursos; D14/D13).
 */
import { describe, expect, it } from 'vitest';

import { combinations, combinationsBig, winCounts } from '../combinatorics';

describe('combinationsBig / combinations â€” valores exatos', () => {
  it('casos de borda: C(n,0) = C(n,n) = 1 e C(0,0) = 1', () => {
    expect(combinations(0, 0)).toBe(1);
    expect(combinations(60, 0)).toBe(1);
    expect(combinations(60, 60)).toBe(1);
    expect(combinations(100, 100)).toBe(1);
  });

  it('valores unitÃ¡rios conhecidos', () => {
    expect(combinations(10, 1)).toBe(10);
    expect(combinations(10, 9)).toBe(10);
    expect(combinations(10, 5)).toBe(252);
    expect(combinations(50, 2)).toBe(1225);
    expect(combinations(25, 15)).toBe(3268760);
    expect(combinations(80, 10)).toBe(1646492110120);
  });

  it('simetria C(n,k) = C(n,n-k) e identidade de Pascal', () => {
    for (const [n, k] of [
      [20, 6],
      [60, 6],
      [80, 5],
      [100, 50],
    ] as const) {
      expect(combinationsBig(n, k)).toBe(combinationsBig(n, n - k));
    }
    // Pascal: C(n,k) = C(n-1,k-1) + C(n-1,k)
    expect(combinations(20, 6)).toBe(combinations(19, 5) + combinations(19, 6));
    expect(combinations(80, 15)).toBe(combinations(79, 14) + combinations(79, 15));
  });

  it('desdobramento da Mega-Sena (regra/preÃ§o do volante, docs/07 Â§2)', () => {
    // C(n,6) Ã— R$ 6,00 â€” mesma tabela do volante oficial: 7â†’7, 8â†’28, 20â†’38.760
    expect(combinations(6, 6)).toBe(1);
    expect(combinations(7, 6)).toBe(7);
    expect(combinations(8, 6)).toBe(28);
    expect(combinations(15, 6)).toBe(5005);
    expect(combinations(20, 6)).toBe(38760);
  });

  it('falha fechada em C(n,k) maior que MAX_SAFE_INTEGER (usar BigInt)', () => {
    expect(() => combinations(100, 50)).toThrow(RangeError);
    expect(combinationsBig(100, 50) > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    // C(100,50) = 100891344545564193334812497256 (exato)
    expect(combinationsBig(100, 50).toString()).toBe('100891344545564193334812497256');
  });

  it('argumentos invÃ¡lidos: nÃ£o-inteiros, negativos e k > n', () => {
    expect(() => combinations(10.5, 2)).toThrow(RangeError);
    expect(() => combinations(-1, 0)).toThrow(RangeError);
    expect(() => combinations(10, -1)).toThrow(RangeError);
    expect(() => combinations(10, 11)).toThrow(RangeError);
    expect(() => combinationsBig(NaN, 0)).toThrow(RangeError);
  });
});

describe('winCounts â€” desdobramento analÃ­tico por faixa (D14)', () => {
  // Casos da doc de regras (docs/07 Â§14), expressos apenas em quantidades:
  // aposta de n dezenas com k acertos contra sorteio de d dezenas.

  it('n=7, k=6, g=6: 1 sena (h=6) + 6 quinas (h=5) + 0 quadras (h=4)', () => {
    expect(winCounts(7, 6, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 1 },
      { hits: 5, count: 6 },
      { hits: 4, count: 0 },
    ]);
  });

  it('n=6, k=5, g=5 (Quina): 1 quina (h=5) + 5 quadras (h=4)', () => {
    expect(winCounts(6, 5, 5, [5, 4])).toEqual([
      { hits: 5, count: 1 },
      { hits: 4, count: 5 },
    ]);
  });

  it('n=20, k=6, g=6 (Mega): 1 sena + 84 quinas + 1.365 quadras', () => {
    // C(6,5)Ã—C(14,1)=84 e C(6,4)Ã—C(14,2)=15Ã—91=1365 (tabela oficial de probabilidade)
    expect(winCounts(20, 6, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 1 },
      { hits: 5, count: 84 },
      { hits: 4, count: 1365 },
    ]);
  });

  it('n=8, k=5, g=6 (Mega): 0 senas + 3 quinas + 15 quadras', () => {
    expect(winCounts(8, 5, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 0 },
      { hits: 5, count: 3 },
      { hits: 4, count: 15 },
    ]);
  });

  it('n=16, k=15, g=15 (LotofÃ¡cil): 1 faixa de 15 + 15 faixas de 14, nenhuma de 13', () => {
    // C(15,15)Ã—C(1,0)=1; C(15,14)Ã—C(1,1)=15; C(15,13)Ã—C(1,2)=0 (sobram sÃ³ 1 dezena)
    expect(winCounts(16, 15, 15, [15, 14, 13])).toEqual([
      { hits: 15, count: 1 },
      { hits: 14, count: 15 },
      { hits: 13, count: 0 },
    ]);
  });

  it('n=17, k=15, g=15 (LotofÃ¡cil): 1 faixa de 15, 30 de 14, 105 de 13', () => {
    // C(15,15)Ã—C(2,0)=1; C(15,14)Ã—C(2,1)=30; C(15,13)Ã—C(2,2)=105
    expect(winCounts(17, 15, 15, [15, 14, 13])).toEqual([
      { hits: 15, count: 1 },
      { hits: 14, count: 30 },
      { hits: 13, count: 105 },
    ]);
  });

  it('n=17, k=13, g=15: sem prÃªmio nas faixas 15 e 14 (h > hits); faixa 13 = 6', () => {
    // h=13: C(13,13)Ã—C(4,2)=6; faixas 14 e 15 exigem mais acertos do que k=13
    expect(winCounts(17, 13, 15, [15, 14, 13])).toEqual([
      { hits: 15, count: 0 },
      { hits: 14, count: 0 },
      { hits: 13, count: 6 },
    ]);
  });

  it('R1 Lotomania (jogo simples de 50, sorteio de 20): aposta de 50 dezenas com k=20 acertos', () => {
    // gameSize = 50 (pick.min), NÃƒO 20 (drawSize). Aposta simples inteira
    // (n = gameSize): rende exatamente a faixa igual a k.
    expect(winCounts(50, 20, 50, [20, 19, 18, 17, 16, 15])).toEqual([
      { hits: 20, count: 1 },
      { hits: 19, count: 0 },
      { hits: 18, count: 0 },
      { hits: 17, count: 0 },
      { hits: 16, count: 0 },
      { hits: 15, count: 0 },
    ]);
  });

  it('R1 Lotomania (jogo 50, sorteio 20): aposta de 50 dezenas com k=19 acertos', () => {
    // SÃ³ a faixa 19 premia: C(19,19)Ã—C(31,31)=1; demais faixas = 0.
    expect(winCounts(50, 19, 50, [20, 19, 18, 17, 16, 15])).toEqual([
      { hits: 20, count: 0 },
      { hits: 19, count: 1 },
      { hits: 18, count: 0 },
      { hits: 17, count: 0 },
      { hits: 16, count: 0 },
      { hits: 15, count: 0 },
    ]);
  });

  it('R1 Timemania (jogo simples de 10, sorteio de 7): aposta de 10 dezenas com k=7', () => {
    // gameSize = 10 (pick.min), NÃƒO 7 (drawSize): faixa 7 = C(7,7)Ã—C(3,3)=1.
    expect(winCounts(10, 7, 10, [7, 6, 5, 4, 3])).toEqual([
      { hits: 7, count: 1 },
      { hits: 6, count: 0 },
      { hits: 5, count: 0 },
      { hits: 4, count: 0 },
      { hits: 3, count: 0 },
    ]);
  });

  it('R1 Timemania (jogo 10, sorteio 7): aposta de 10 dezenas com k=5', () => {
    // Faixa 5 = C(5,5)Ã—C(5,5)=1; faixas 6 e 7 impossÃ­veis com k=5.
    expect(winCounts(10, 5, 10, [7, 6, 5, 4, 3])).toEqual([
      { hits: 7, count: 0 },
      { hits: 6, count: 0 },
      { hits: 5, count: 1 },
      { hits: 4, count: 0 },
      { hits: 3, count: 0 },
    ]);
  });

  it('faixa impossÃ­vel (h > hits) rende 0, sem lanÃ§ar', () => {
    expect(winCounts(10, 3, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 0 },
      { hits: 5, count: 0 },
      { hits: 4, count: 0 },
    ]);
  });

  it('nenhum acerto (k=0) rende 0 em toda faixa numÃ©rica', () => {
    expect(winCounts(20, 0, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 0 },
      { hits: 5, count: 0 },
      { hits: 4, count: 0 },
    ]);
  });

  it('argumentos impossÃ­veis falham fechado (RangeError)', () => {
    expect(() => winCounts(0, 0, 6, [6])).toThrow(RangeError);
    expect(() => winCounts(6, 7, 6, [6])).toThrow(RangeError); // hits > betSize
    expect(() => winCounts(6, 6, 5, [5])).toThrow(RangeError); // hits > gameSize
    expect(() => winCounts(6, 5, 6, [4.5])).toThrow(RangeError);
    expect(() => winCounts(6, 5, 6.5, [4])).toThrow(RangeError);
  });
});
