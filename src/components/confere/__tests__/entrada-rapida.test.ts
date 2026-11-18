import { describe, expect, it } from 'vitest';

import { ENTRADA_MAX_CARACTERES, parseEntradaRapida } from '../entrada-rapida';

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

  describe('teto antecipado (auditor-seg, BAIXO/robustez docs/13)', () => {
    it('texto gigante (acima de 2000 caracteres) → erro ANTES de qualquer processamento', () => {
      const gigante = '1 '.repeat(1500); // 3000 caracteres
      expect(gigante.length).toBeGreaterThan(ENTRADA_MAX_CARACTERES);
      const r = parseEntradaRapida(gigante, UNIVERSO_MEGA, 20);
      expect(r).toMatchObject({ ok: false });
      if (!r.ok) expect(r.erro).toContain('2000 caracteres');
    });

    it('10 mil números colados → erro pelo teto de caracteres (não trava)', () => {
      const dezMil = Array.from({ length: 10_000 }, (_, i) =>
        String((i % 60) + 1).padStart(2, '0'),
      ).join(' ');
      const r = parseEntradaRapida(dezMil, UNIVERSO_MEGA, 20);
      expect(r).toMatchObject({ ok: false });
      if (!r.ok) expect(r.erro).toContain('2000 caracteres');
    });

    it('muitos tokens dentro do teto de caracteres (>300 grupos) → erro de tokens', () => {
      // 400 grupos de 1 dígito separados por espaço = ~800 caracteres (ok),
      // mas acima do teto de 300 grupos.
      const muitos = Array.from({ length: 400 }, () => '1').join(' ');
      expect(muitos.length).toBeLessThanOrEqual(ENTRADA_MAX_CARACTERES);
      const r = parseEntradaRapida(muitos, UNIVERSO_MEGA, 20);
      expect(r).toMatchObject({ ok: false });
      if (!r.ok) expect(r.erro).toContain('limite é de 300');
    });

    it('no teto exato ainda processa (300 grupos de 1 dígito)', () => {
      const exato = Array.from({ length: 300 }, () => '1').join(' ');
      const r = parseEntradaRapida(exato, UNIVERSO_MEGA, 20);
      // 300 tokens, todos "1": única dezena 1 (dedupe) → ok.
      expect(r).toEqual({ ok: true, dezenas: [1] });
    });

    it('só separadores (sem dígitos) → erro amigável, nunca dezena falsa', () => {
      for (const soSeparadores of [',,, ;;;', ' ,  ,  ', '--  --']) {
        const r = parseEntradaRapida(soSeparadores, UNIVERSO_MEGA, 20);
        expect(r, `entrada "${soSeparadores}"`).toEqual({
          ok: false,
          erro: 'Digite ou cole as dezenas para aplicar.',
        });
      }
    });

    it('teto no LIMITE de caracteres (2000 exatos) não é recusado pelo comprimento', () => {
      // 2000 caracteres exatos de dígitos colados de 2 em 2: passa o teto de
      // comprimento e cai na validação estrutural (pares + máximo de dezenas).
      const limite = Array.from({ length: 1000 }, (_, i) =>
        String((i % 60) + 1).padStart(2, '0'),
      ).join('');
      expect(limite.length).toBe(ENTRADA_MAX_CARACTERES);
      const r = parseEntradaRapida(limite, UNIVERSO_MEGA, 20);
      expect(r).toMatchObject({ ok: false });
      if (!r.ok) expect(r.erro).toContain('no máximo 20');
    });
  });
});
