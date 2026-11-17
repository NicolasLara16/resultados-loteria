import { describe, expect, it } from 'vitest';

import { parseEntradaRapida } from '../entrada-rapida';

/**
 * MV2-05c (docs/19 §6.4): parser PURO da Entrada Rápida. A aposta aplicada
 * continua vivendo SÓ na memória do cliente (P1/D21) — nada aqui toca rede,
 * URL ou storage; a sentinela de privacidade E2E cobre o campo montado.
 */
describe('parseEntradaRapida (Entrada Rápida, MV2-05c)', () => {
  const UNIVERSO_MEGA = { min: 1, max: 60 };
  const UNIVERSO_LOTOMANIA = { min: 0, max: 99 };

  it('aceita separadores: "04 12 23" → [4, 12, 23], únicas e ordenadas', () => {
    const r = parseEntradaRapida('04 12 23', UNIVERSO_MEGA, 20);
    expect(r).toEqual({ ok: true, dezenas: [4, 12, 23] });
  });

  it('aceita vírgulas e dígitos soltos: "4, 5, 6" → [4, 5, 6]', () => {
    const r = parseEntradaRapida('4, 5, 6', UNIVERSO_MEGA, 20);
    expect(r).toEqual({ ok: true, dezenas: [4, 5, 6] });
  });

  it('aceita coladas em pares: "041223" → [4, 12, 23] (MV2-05c)', () => {
    const r = parseEntradaRapida('041223', UNIVERSO_MEGA, 20);
    expect(r).toEqual({ ok: true, dezenas: [4, 12, 23] });
  });

  it('Lotomania: "00" → 0 (D13) em token e em par colado', () => {
    expect(parseEntradaRapida('00', UNIVERSO_LOTOMANIA, 50)).toEqual({
      ok: true,
      dezenas: [0],
    });
    expect(parseEntradaRapida('00 10', UNIVERSO_LOTOMANIA, 50)).toEqual({
      ok: true,
      dezenas: [0, 10],
    });
    expect(parseEntradaRapida('0010', UNIVERSO_LOTOMANIA, 50)).toEqual({
      ok: true,
      dezenas: [0, 10],
    });
  });

  it('dedup silently e ordena crescente', () => {
    const r = parseEntradaRapida('10 04 10 02', UNIVERSO_MEGA, 20);
    expect(r).toEqual({ ok: true, dezenas: [2, 4, 10] });
  });

  it('vazio → erro amigável (aria-live)', () => {
    const r = parseEntradaRapida('   ', UNIVERSO_MEGA, 20);
    expect(r).toEqual({ ok: false, erro: 'Digite ou cole as dezenas para aplicar.' });
  });

  it('fora do universo → erro com a faixa (ex.: 61 na Mega)', () => {
    const r = parseEntradaRapida('04 61', UNIVERSO_MEGA, 20);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.erro).toContain('(1 a 60)');
  });

  it('colada com dígitos ímpares → erro explicando pares', () => {
    const r = parseEntradaRapida('04122', UNIVERSO_MEGA, 20);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.erro).toContain('pares de 2 dígitos');
  });

  it('acima do máximo da modalidade → erro com o limite (ex.: 21 na Mega)', () => {
    const muitas = Array.from({ length: 21 }, (_, i) => String(i + 1).padStart(2, '0')).join(' ');
    const r = parseEntradaRapida(muitas, UNIVERSO_MEGA, 20);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.erro).toContain('no máximo 20');
  });

  it('token com 3+ dígitos separado → erro (não adivinha)', () => {
    const r = parseEntradaRapida('0412 23', UNIVERSO_MEGA, 20);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.erro).toContain('2 dígitos');
  });

  it('entrada vazia dentro do máximo: não valida mínimo (aposta parcial é permitida)', () => {
    const r = parseEntradaRapida('07', UNIVERSO_MEGA, 20);
    expect(r).toEqual({ ok: true, dezenas: [7] });
  });
});
