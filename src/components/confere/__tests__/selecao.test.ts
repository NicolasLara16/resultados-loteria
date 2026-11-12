import { describe, expect, it } from 'vitest';

import { completarSelecao, limparSelecao, toggleDezena, vizinhoGrade } from '../selecao';

describe('selecao (helpers puros do volante, docs/10 §3.2/§5.1)', () => {
  it('toggleDezena adiciona em ordem crescente e remove sem duplicar', () => {
    expect(toggleDezena([], 10, 20)).toEqual([10]);
    expect(toggleDezena([10, 2], 5, 20)).toEqual([2, 5, 10]);
    expect(toggleDezena([2, 5, 10], 5, 20)).toEqual([2, 10]);
  });

  it('toggleDezena respeita o limite máximo (no-op ao atingir 20)', () => {
    const cheia = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(toggleDezena(cheia, 21, 20)).toEqual(cheia);
  });

  it('limparSelecao zera a aposta (botão Limpar)', () => {
    expect(limparSelecao()).toEqual([]);
  });

  it('completarSelecao preenche até o mínimo sem repetir dezenas', () => {
    const universo = { min: 1, max: 60 };
    const resultado = completarSelecao([5, 30], 6, universo);
    expect(resultado).toHaveLength(6);
    expect(new Set(resultado).size).toBe(6);
    expect(resultado).toContain(5);
    expect(resultado).toContain(30);
    expect(resultado).toEqual([...resultado].sort((a, b) => a - b));
    for (const dezena of resultado) {
      expect(dezena).toBeGreaterThanOrEqual(1);
      expect(dezena).toBeLessThanOrEqual(60);
    }
  });

  it('completarSelecao não faz nada quando já há dezenas suficientes', () => {
    expect(completarSelecao([1, 2, 3, 4, 5, 6], 6, { min: 1, max: 60 })).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });

  it('vizinhoGrade: navegação em grade de 6 colunas (mobile)', () => {
    const colunas = 6;
    // índice 7 (linha 1, coluna 1) da grade de 60
    expect(vizinhoGrade(7, 'ArrowRight', colunas, 60)).toBe(8);
    expect(vizinhoGrade(7, 'ArrowLeft', colunas, 60)).toBe(6);
    expect(vizinhoGrade(7, 'ArrowDown', colunas, 60)).toBe(13);
    expect(vizinhoGrade(7, 'ArrowUp', colunas, 60)).toBe(1);
    expect(vizinhoGrade(7, 'Home', colunas, 60)).toBe(6);
    expect(vizinhoGrade(7, 'End', colunas, 60)).toBe(11);
  });

  it('vizinhoGrade: 10 colunas no desktop e bordas da grade', () => {
    const colunas = 10;
    expect(vizinhoGrade(5, 'ArrowRight', colunas, 60)).toBe(6);
    expect(vizinhoGrade(9, 'ArrowRight', colunas, 60)).toBe(9); // fim da linha: fica
    expect(vizinhoGrade(55, 'ArrowDown', colunas, 60)).toBe(55); // última linha
    expect(vizinhoGrade(2, 'ArrowUp', colunas, 60)).toBe(2); // primeira linha
    expect(vizinhoGrade(59, 'End', colunas, 60)).toBe(59);
    expect(vizinhoGrade(30, 'TeclaQualquer', colunas, 60)).toBe(30);
  });
});
