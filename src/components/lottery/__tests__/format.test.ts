import { describe, expect, it } from 'vitest';

import {
  formatBRLFromCents,
  formatDataHoraCurtaBRT,
  formatDateTimeBRT,
  formatDateBR,
  formatInt,
  padDezena,
} from '../format';

describe('helpers de formatação da UI (puros, docs/09 P7 / D27)', () => {
  it('padDezena aplica padStart(2, "0") (D13)', () => {
    expect(padDezena(6)).toBe('06');
    expect(padDezena(42)).toBe('42');
    expect(padDezena(0)).toBe('00');
  });

  it('formatBRLFromCents divide centavos por 100 e formata pt-BR', () => {
    // Intl pt-BR usa espaço inquebrável (U+00A0) após o cifrão.
    expect(formatBRLFromCents(78_726_100)).toBe('R$\u00A0787.261,00');
    expect(formatBRLFromCents(1_000_00)).toBe('R$\u00A01.000,00');
    expect(formatBRLFromCents(50)).toBe('R$\u00A00,50');
  });

  it('formatInt agrupa milhares em pt-BR', () => {
    expect(formatInt(1_687)).toBe('1.687');
    expect(formatInt(7)).toBe('7');
  });

  it('formatDateBR usa split puro, SEM new Date (P7: fuso não desloca o dia)', () => {
    expect(formatDateBR('2025-09-13')).toBe('13/09/2025');
    // P7: "2025-09-01" lido como Date viraria 31/08 em UTC−3; aqui nunca.
    expect(formatDateBR('2025-09-01')).toBe('01/09/2025');
  });

  it('formatDateBR devolve a entrada intacta se não for YYYY-MM-DD', () => {
    expect(formatDateBR('não-datado')).toBe('não-datado');
  });

  describe('formatDateTimeBRT (UpdateStatus, docs/17 §3.2 / docs/18 §7.4)', () => {
    it('carimbo já em -03:00 fica como está (relógio de Brasília)', () => {
      expect(formatDateTimeBRT('2026-11-17T20:10:05-03:00')).toBe('17/11/2026 às 20:10');
    });

    it('converte fuso: UTC (-00:00/Z) → Brasília subtrai 3h (rolagem de dia pura)', () => {
      // 02:10 UTC = 23:10 do dia ANTERIOR em BRT.
      expect(formatDateTimeBRT('2026-11-18T02:10:00Z')).toBe('17/11/2026 às 23:10');
      expect(formatDateTimeBRT('2026-11-18T02:10:00+00:00')).toBe('17/11/2026 às 23:10');
      // 03:00 UTC = 00:00 do dia anterior (virada de mês/ano também pura).
      expect(formatDateTimeBRT('2027-01-01T02:00:00Z')).toBe('31/12/2026 às 23:00');
    });

    it('converte fuso positivo (+00:03) e segundos fracionados', () => {
      // 05:10 em +03:00 = 02:10 UTC = 23:10 BRT do dia anterior.
      expect(formatDateTimeBRT('2026-11-18T05:10:00+03:00')).toBe('17/11/2026 às 23:10');
      expect(formatDateTimeBRT('2026-11-17T20:10:05.123-03:00')).toBe('17/11/2026 às 20:10');
    });

    it('sem segundos e sem fuso: assume BRT (worker grava com fuso)', () => {
      expect(formatDateTimeBRT('2026-11-17T20:10')).toBe('17/11/2026 às 20:10');
    });

    it('versão curta (cards da Home): "17/11 às 20:10"', () => {
      expect(formatDataHoraCurtaBRT('2026-11-17T20:10:05-03:00')).toBe('17/11 às 20:10');
      expect(formatDataHoraCurtaBRT('2026-11-18T02:10:00Z')).toBe('17/11 às 23:10');
    });

    it('entrada inválida devolve a entrada intacta (nunca inventa)', () => {
      expect(formatDateTimeBRT('não-datado')).toBe('não-datado');
      expect(formatDateTimeBRT('2026-11-17')).toBe('2026-11-17'); // data pura não é carimbo
    });
  });
});
