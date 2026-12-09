import { describe, expect, it } from 'vitest';

import { renderizarFaq, renderizarPagina } from '../editorial-render';
import { isEditorialPublished } from '../editorial-registry';
import { getById, listEnabled } from '@/lotteries/core/registry';
import { lotomaniaEditorial } from '@/lotteries/lotomania/editorial';
import { quinaEditorial } from '@/lotteries/quina/editorial';

/**
 * Etapa 4C/E marco 2: renderização da copy editorial (placeholders
 * resolvidos pelo motor puro, blocos estruturais como marcadores, gate
 * anti-thin de palavras); o HOLD da V2 foi removido (ed8b16e).
 */

const QUINA_RULES = getById('quina')!.rules!;
const LOTOMANIA_RULES = getById('lotomania')!.rules!;

describe('renderizarPagina (placeholders → texto, marcadores → componentes)', () => {
  it('resolve {{regra:...}} e {{fato:...}} no texto (nenhum placeholder resta)', () => {
    const parsed = { lottery: 'quina', paginas: quinaEditorial.paginas } as never;
    void parsed;
    const editorial = { lottery: 'quina', paginas: quinaEditorial.paginas } as never;
    void editorial;
    const dados = renderizarPagina(
      { lottery: 'quina', paginas: quinaEditorial.paginas } as never,
      'como-jogar',
      QUINA_RULES,
    );
    expect(dados.titulo).not.toContain('{{');
    expect(dados.descricao).not.toContain('{{');
    for (const s of dados.secoes) {
      expect(s.titulo).not.toContain('{{');
      for (const b of s.blocos) {
        if (b.tipo === 'paragrafo') expect(b.texto).not.toContain('{{');
        if (b.tipo === 'lista') for (const i of b.itens ?? []) expect(i).not.toContain('{{');
      }
    }
  });

  it('placeholders numéricos viram valores REAIS do rules (preço com centavos D27)', () => {
    const dados = renderizarPagina(
      { lottery: 'quina', paginas: quinaEditorial.paginas } as never,
      'como-jogar',
      QUINA_RULES,
    );
    // Quina: R$ 3,00 e universo 1 a 80 — valores de rules, nunca inventados.
    expect(
      dados.secoes.some((s) =>
        s.blocos.some((b) => b.tipo === 'paragrafo' && (b.texto ?? '').includes('R$ 3,00')),
      ),
    ).toBe(true);
    expect(JSON.stringify(dados)).toContain('80');
  });

  it('blocos estruturais voltam como marcadores para os componentes da página', () => {
    const dados = renderizarPagina(
      { lottery: 'quina', paginas: quinaEditorial.paginas } as never,
      'regras-e-premiacao',
      QUINA_RULES,
    );
    const tipos = dados.secoes.flatMap((s) => s.blocos.map((b) => b.tipo));
    expect(tipos).toContain('tabela-faixas');
  });

  it('gate anti-thin: palavras contadas no texto renderizado >= mínimo (docs/19 §2.3)', () => {
    const dados = renderizarPagina(
      { lottery: 'lotomania', paginas: lotomaniaEditorial.paginas } as never,
      'como-jogar',
      LOTOMANIA_RULES,
    );
    expect(dados.palavras).toBeGreaterThanOrEqual(dados.minimo);
    expect(dados.minimo).toBe(450); // como-jogar: docs/19 §2.3
  });

  it('sem HOLD: as páginas antes retidas (Mega hub/calendário, Quina como-conferir) publicam', () => {
    expect(isEditorialPublished('megasena', 'hub')).toBe(true);
    expect(isEditorialPublished('megasena', 'calendario-de-sorteios')).toBe(true);
    expect(isEditorialPublished('quina', 'como-conferir')).toBe(true);
  });
});

describe('renderizarFaq (FAQPage 1:1 com o visível, D59)', () => {
  it('devolve as perguntas renderizadas para o JSON-LD espelhar o visível', () => {
    const faq = renderizarFaq(
      { lottery: 'quina', paginas: quinaEditorial.paginas } as never,
      QUINA_RULES,
    );
    expect(faq.perguntas.length).toBeGreaterThanOrEqual(6); // FAQ_RULES.min
    for (const p of faq.perguntas) {
      expect(p.pergunta).not.toContain('{{');
      expect(p.resposta).not.toContain('{{');
      expect(p.resposta.length).toBeGreaterThan(0);
    }
  });
});

describe('listEnabled (escopo da etapa)', () => {
  it('o registro editorial cobre as 4 modalidades habilitadas', () => {
    expect(listEnabled().map((m) => m.id)).toEqual(['megasena', 'lotofacil', 'quina', 'lotomania']);
  });
});
