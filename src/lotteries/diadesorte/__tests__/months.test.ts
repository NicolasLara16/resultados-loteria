/**
 * Testes da tabela do Mês da Sorte (`diadesorte/months.ts`, D15): o adapter
 * (3.2-3) usa `monthIdFromLabel` para mapear o rótulo do payload oficial
 * (`nomeTimeCoracaoMesSorte`, ex.: `"Março"`) para 1–12, normalizando por
 * NFD (docs/12 §2.7). Rótulo desconhecido é falha fechada.
 */
import { describe, expect, it } from 'vitest';

import { MONTHS, monthIdFromLabel, monthLabel, normalizeMonthLabel } from '../months';

describe('MONTHS — tabela fixa do calendário (1–12)', () => {
  it('12 meses, ids 1–12 em ordem, rótulos pt-BR completos (pílulas do volante)', () => {
    expect(MONTHS.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(MONTHS.map((m) => m.label)).toEqual([
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ]);
  });
});

describe('monthIdFromLabel — rótulo do payload oficial → 1–12 (docs/12 §2.7)', () => {
  it('rótulos reais do payload: "Março" → 3; forma com NFD (cedilha decomposta) → 3', () => {
    expect(monthIdFromLabel('Março')).toBe(3);
    // A mesma string com o cedilha em forma decomposta (NFD, U+0063 + U+0327):
    const nfd = 'Março'.normalize('NFD');
    expect(nfd).not.toBe('Março'); // bytes diferentes, mesmo mês
    expect(monthIdFromLabel(nfd)).toBe(3);
  });

  it('caixa, acentos e espaços não importam; todos os 12 rótulos fecham o ciclo', () => {
    expect(monthIdFromLabel('JANEIRO')).toBe(1);
    expect(monthIdFromLabel(' dezembro ')).toBe(12);
    for (const m of MONTHS) {
      expect(monthIdFromLabel(m.label)).toBe(m.id);
      // Sem acento (como um operador digitaria): "marco", "setembro"…
      expect(monthIdFromLabel(normalizeMonthLabel(m.label))).toBe(m.id);
    }
  });

  it('falha fechada: rótulo desconhecido, vazio ou não-textual lança RangeError', () => {
    expect(() => monthIdFromLabel('Mês inválido')).toThrow(RangeError);
    expect(() => monthIdFromLabel('')).toThrow(RangeError);
    expect(() => monthIdFromLabel('març')).toThrow(RangeError);
    expect(() => monthIdFromLabel(undefined as unknown as string)).toThrow(RangeError);
    expect(() => monthIdFromLabel(null as unknown as string)).toThrow(RangeError);
  });
});

describe('monthLabel — id → rótulo pt-BR (falha fechada)', () => {
  it('1 → "Janeiro", 12 → "Dezembro"; id fora de 1–12 lança RangeError', () => {
    expect(monthLabel(1)).toBe('Janeiro');
    expect(monthLabel(12)).toBe('Dezembro');
    expect(() => monthLabel(0)).toThrow(RangeError);
    expect(() => monthLabel(13)).toThrow(RangeError);
    expect(() => monthLabel(3.5)).toThrow(RangeError);
  });
});
