/**
 * Contrato editorial 4B (docs/18 §8.1/§8.3, D63–D65): schema, números só via
 * placeholder, fatos só VERIFICADOS da modalidade, fonte obrigatória,
 * volume mínimo, FAQ e similaridade entre modalidades. Conteúdo SINTÉTICO de
 * teste (nunca é publicado): a copy real é do adm-design.
 */
import { describe, expect, it } from 'vitest';

import {
  EDITORIAL_PAGES,
  MIN_WORDS,
  countWords,
  evaluatePublication,
  renderText,
  similarity,
  validateEditorial,
  type EditorialInput,
} from '../editorial';
import { getById } from '../registry';
import type { LotteryId } from '../types';

const rules = (id: LotteryId) => getById(id)!.rules!;

/** Vocabulário sem dígitos; cada modalidade sorteia uma ordem própria (seed). */
const VOCAB = (
  'aposta volante sorteio resultado prêmio faixa acerto conferência dezena bilhete concurso ' +
  'lotérica comprovante portal navegador privacidade regra escolha marcação jogo chance ' +
  'valor rateio acumulado especial anual semana noite canal oficial atendimento leitura ' +
  'cuidado atenção conferir guardar papel tela número grupo cota bolão teimosinha surpresinha ' +
  'resgate agência prazo documento identidade titular recibo dúvida resposta exemplo caso ' +
  'mesa cidade estado público transmissão vídeo globo bola ordem sequência registro'
).split(' ');

function prose(seed: string, words: number): string {
  let x = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const out: string[] = [];
  for (let i = 0; i < words; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    out.push(VOCAB[x % VOCAB.length]!);
  }
  return `${out.join(' ')}.`;
}

/** Página válida com ~`words` palavras e um fato verificado da modalidade. */
function pagina(seed: string, words: number, fato: string, chave: string) {
  return {
    titulo: 'Como funciona',
    descricao: 'Guia da modalidade com regras oficiais.',
    secoes: [
      {
        titulo: 'Visão geral',
        blocos: [
          { tipo: 'paragrafo' as const, texto: `Preço oficial: {{fato:${fato}.${chave}}}.` },
          // Parágrafos de até ~100 palavras (o schema limita cada texto a 2000 caracteres).
          ...Array.from({ length: Math.ceil(words / 100) }, (_, i) => ({
            tipo: 'paragrafo' as const,
            texto: prose(`${seed}-${i}`, Math.min(100, words - i * 100)),
            escopo: 'portal' as const,
          })),
          { tipo: 'tabela-apostas' as const },
        ],
      },
    ],
  };
}

function faq(seed: string, fato: string) {
  return {
    titulo: 'Perguntas frequentes',
    descricao: 'Dúvidas reais da modalidade.',
    perguntas: Array.from({ length: 7 }, (_, i) => ({
      pergunta: `Pergunta ${'ABCDEFG'[i]} da modalidade?`,
      resposta: `${prose(`${seed}-${i}`, 80)} Veja {{fato:${fato}.preco}}.`,
      comum: i < 2,
    })),
  };
}

/** Editorial completo e válido (as 7 páginas) para uma modalidade. */
function editorial(id: LotteryId, fato: string, seed: string = id): EditorialInput {
  const paginas = Object.fromEntries(
    EDITORIAL_PAGES.filter((p) => p !== 'perguntas-frequentes').map((p) => [
      p,
      pagina(`${seed}-${p}`, MIN_WORDS[p] + 20, fato, 'preco'),
    ]),
  );
  return {
    lottery: id,
    paginas: { ...paginas, 'perguntas-frequentes': faq(`${seed}-faq`, fato) },
  } as EditorialInput;
}

describe('renderText: números só via placeholder (regra 1) e fatos válidos (regra 2)', () => {
  it('interpola fato verificado e regra de rules.ts', () => {
    const r = renderText(
      'Custa {{fato:MS-02.preco}}; marque de {{regra:dezenas-min}} a {{regra:dezenas-max}}, preço verificado em {{regra:preco-desde}}.',
      'megasena',
      rules('megasena'),
    );
    expect(r.errors).toEqual([]);
    expect(r.text).toBe('Custa R$ 6,00; marque de 6 a 20, preço verificado em 12/11/2026.');
    expect(r.factIds).toEqual(['MS-02']);
  });

  it('lotomania exibe o universo com 2 dígitos (00 a 99)', () => {
    const r = renderText(
      '{{regra:universo-min}} a {{regra:universo-max}}',
      'lotomania',
      rules('lotomania'),
    );
    expect(r.text).toBe('00 a 99');
  });

  it('número literal fora de placeholder é erro (inclusive em título)', () => {
    expect(renderText('Custa R$ 6,00', 'megasena', rules('megasena')).errors[0]).toMatch(/literal/);
    expect(renderText('A 1ª faixa', 'megasena', rules('megasena')).errors[0]).toMatch(/literal/);
  });

  it('rejeita fato inexistente, BLOQUEADO, de outra modalidade ou chave ausente', () => {
    const r = (t: string) => renderText(t, 'megasena', rules('megasena')).errors.join(' | ');
    expect(r('{{fato:MS-99.x}}')).toMatch(/inexistente/);
    expect(r('{{fato:MS-12.data}}')).toMatch(/BLOQUEADO/);
    expect(r('{{fato:LF-02.preco}}')).toMatch(/outra modalidade/);
    expect(r('{{fato:MS-02.naoexiste}}')).toMatch(/chave ausente/);
    expect(r('{{regra:inventada}}')).toMatch(/regra desconhecida/);
    expect(r('{{x:MS-02}}')).toMatch(/desconhecido/);
    expect(r('{{fato:MS-02.preco')).toMatch(/malformado/);
  });
});

describe('validateEditorial (uma modalidade)', () => {
  it('editorial completo e válido: as 7 páginas sem erro (antes da similaridade)', () => {
    const reports = validateEditorial(editorial('megasena', 'MS-02'), rules('megasena'));
    expect(reports.map((r) => r.page)).toEqual([...EDITORIAL_PAGES]);
    for (const r of reports) {
      expect(r.errors, r.page).toEqual([]);
      expect(r.published, r.page).toBe(true);
      expect(r.words).toBeGreaterThanOrEqual(r.minWords);
      expect(r.factIds).toContain('MS-02');
    }
  });

  it('página ausente não publica (404 + fora do sitemap)', () => {
    const input = editorial('quina', 'QN-02') as { paginas: Record<string, unknown> };
    delete input.paginas['calendario-de-sorteios'];
    const r = validateEditorial(input, rules('quina')).find(
      (x) => x.page === 'calendario-de-sorteios',
    )!;
    expect(r.published).toBe(false);
    expect(r.errors).toEqual(['página sem conteúdo']);
  });

  it('afirmação sobre a CAIXA sem fato citado é erro; escopo portal dispensa', () => {
    const input = editorial('megasena', 'MS-02') as {
      paginas: { hub: { secoes: { blocos: unknown[] }[] } };
    };
    input.paginas.hub.secoes[0]!.blocos.push({ tipo: 'paragrafo', texto: 'A CAIXA garante tudo.' });
    const hub = validateEditorial(input, rules('megasena')).find((r) => r.page === 'hub')!;
    expect(hub.published).toBe(false);
    expect(hub.errors.join(' ')).toMatch(/sem fato citado/);
  });

  it('fato BLOQUEADO declarado em `fatos` também bloqueia a página', () => {
    const input = editorial('lotomania', 'LM-02') as {
      paginas: { hub: { secoes: { blocos: { fatos?: string[] }[] }[] } };
    };
    input.paginas.hub.secoes[0]!.blocos[0]!.fatos = ['LM-09'];
    const hub = validateEditorial(input, rules('lotomania')).find((r) => r.page === 'hub')!;
    expect(hub.errors.join(' ')).toMatch(/LM-09 está BLOQUEADO/);
  });

  it('volume abaixo do mínimo do docs/19 §2.3 não publica', () => {
    const input = editorial('lotofacil', 'LF-02') as { paginas: Record<string, unknown> };
    input.paginas['como-jogar'] = pagina('curta', 50, 'LF-02', 'preco');
    const r = validateEditorial(input, rules('lotofacil')).find((x) => x.page === 'como-jogar')!;
    expect(r.published).toBe(false);
    expect(r.errors[0]).toMatch(/volume insuficiente/);
  });

  it('FAQ: mínimo 6, no máximo 2 comuns e pelo menos 5 exclusivas', () => {
    const input = editorial('quina', 'QN-02') as {
      paginas: { 'perguntas-frequentes': { perguntas: { comum: boolean }[] } };
    };
    input.paginas['perguntas-frequentes'].perguntas.forEach((p) => (p.comum = true));
    const r = validateEditorial(input, rules('quina')).find(
      (x) => x.page === 'perguntas-frequentes',
    )!;
    expect(r.errors.join(' ')).toMatch(/comuns/);
    expect(r.errors.join(' ')).toMatch(/exclusivas/);
  });

  it('schema inválido ou modalidade trocada: nada publica (falha fechada)', () => {
    expect(
      validateEditorial({ lottery: 'megasena' }, rules('megasena')).every((r) => !r.published),
    ).toBe(true);
    const trocado = validateEditorial(editorial('quina', 'QN-02'), rules('megasena'));
    expect(trocado.every((r) => !r.published && r.errors[0]!.includes('validado com rules'))).toBe(
      true,
    );
  });
});

describe('similaridade e publicação determinística (X6/D65)', () => {
  it('Jaccard de shingles: idêntico = 1, disjunto = 0', () => {
    const t = prose('a', 60);
    expect(similarity(t, t)).toBe(1);
    expect(similarity('um dois tres quatro cinco seis', 'sete oito nove dez onze doze')).toBe(0);
    expect(countWords('Custa R$ 6,00 por aposta')).toBe(5);
  });

  it('modalidades com textos próprios publicam todas as páginas', () => {
    const reports = evaluatePublication([
      { editorial: editorial('megasena', 'MS-02'), rules: rules('megasena') },
      { editorial: editorial('quina', 'QN-02'), rules: rules('quina') },
    ]);
    expect(reports).toHaveLength(14);
    expect(reports.every((r) => r.published)).toBe(true);
  });

  it('template copiado entre modalidades (só muda o nome/valor) NÃO publica nas duas', () => {
    const reports = evaluatePublication([
      { editorial: editorial('megasena', 'MS-02', 'mesmo-texto'), rules: rules('megasena') },
      { editorial: editorial('quina', 'QN-02', 'mesmo-texto'), rules: rules('quina') },
    ]);
    for (const r of reports) {
      expect(r.published, `${r.lottery}/${r.page}`).toBe(false);
      expect(r.errors.join(' ')).toMatch(/similaridade/);
    }
  });

  it('é determinística: mesma entrada, mesmo resultado', () => {
    const entrada = [{ editorial: editorial('lotomania', 'LM-02'), rules: rules('lotomania') }];
    expect(evaluatePublication(entrada)).toEqual(evaluatePublication(entrada));
  });
});
