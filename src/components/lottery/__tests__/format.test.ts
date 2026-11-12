import { describe, expect, it } from 'vitest';

import { formatBRLFromCents, formatDateBR, formatInt, padDezena } from '../format';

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
});
