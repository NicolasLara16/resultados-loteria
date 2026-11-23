/**
 * Renderização do conteúdo editorial (Etapa 4C/E; docs/19 §2.2/§2.3, D63–D65).
 *
 * Converte o `Editorial` validado da 4B em dados PRONTOS para as páginas:
 * - placeholders `{{fato:...}}`/`{{regra:...}}` resolvidos pelo motor puro
 *   (`renderText` do core — nenhum número literal na copy);
 * - blocos ESTRUTURAIS (`tabela-apostas`, `tabela-faixas`, `proximo-concurso`,
 *   `exemplo-conferencia`) voltam como MARCADORES — as páginas renderizam com
 *   os componentes existentes (PrizeTable etc., dados reais de rules/snapshot);
 * - contagem de palavras do texto RENDERIZADO para o gate anti-thin
 *   (volume mínimo de docs/19 §2.3), computada no SSR.
 *
 * Server-safe (sem `'use client'`): usado por páginas do `(informativo)`.
 */

import {
  countWords,
  MIN_WORDS,
  renderText,
  type Bloco,
  type Editorial,
  type EditorialPage,
} from '@/lotteries/core/editorial';
import type { LotteryRules } from '@/lotteries/core/types';

/** Bloco estrutural já renderizado por componente da página (não é texto). */
export interface BlocoEstrutural {
  tipo: Extract<
    Bloco,
    { tipo: 'tabela-apostas' | 'tabela-faixas' | 'proximo-concurso' | 'exemplo-conferencia' }
  >['tipo'];
}

/** Bloco de TEXTO pronto para renderizar (parágrafo/lista). */
export interface BlocoTexto {
  tipo: 'paragrafo' | 'lista';
  texto?: string;
  itens?: string[];
}

export interface SecaoRenderizada {
  titulo: string;
  blocos: (BlocoTexto | BlocoEstrutural)[];
}

export interface PaginaRenderizada {
  titulo: string;
  descricao: string;
  secoes: SecaoRenderizada[];
  /** Palavras do texto renderizado (gate anti-thin, docs/19 §2.3). */
  palavras: number;
  minimo: number;
}

/** Resolve um bloco do editorial para dados prontos (texto ou marcador). */
function resolverBloco(
  bloco: Bloco,
  lottery: Parameters<typeof renderText>[1],
  rules: LotteryRules,
): BlocoTexto | BlocoEstrutural {
  if (bloco.tipo === 'paragrafo') {
    return { tipo: 'paragrafo', texto: renderText(bloco.texto, lottery, rules).text };
  }
  if (bloco.tipo === 'lista') {
    return { tipo: 'lista', itens: bloco.itens.map((i) => renderText(i, lottery, rules).text) };
  }
  // Estruturais: marcador para o componente da página (dados de rules/snapshot).
  return { tipo: bloco.tipo };
}

/** Renderiza UMA página editorial (hub/concurso/5 pilares) de UMA modalidade. */
export function renderizarPagina(
  editorial: Editorial,
  page: EditorialPage,
  rules: LotteryRules,
): PaginaRenderizada {
  const conteudo = editorial.paginas[page];
  if (conteudo === undefined || 'perguntas' in conteudo) {
    // Página ausente/FAQ: quem chama só usa com páginas publicadas do mapa.
    return { titulo: '', descricao: '', secoes: [], palavras: 0, minimo: MIN_WORDS[page] };
  }
  const secoes = conteudo.secoes.map((secao) => ({
    titulo: renderText(secao.titulo, editorial.lottery, rules).text,
    blocos: secao.blocos.map((b) => resolverBloco(b, editorial.lottery, rules)),
  }));
  const palavras =
    countWords(conteudo.titulo) +
    countWords(conteudo.descricao) +
    secoes.reduce(
      (total, s) =>
        total +
        countWords(s.titulo) +
        s.blocos.reduce((acc, b) => {
          if (b.tipo === 'paragrafo') return acc + countWords(b.texto ?? '');
          if (b.tipo === 'lista')
            return acc + (b.itens ?? []).reduce((a, i) => a + countWords(i), 0);
          return acc;
        }, 0),
      0,
    );
  return {
    titulo: renderText(conteudo.titulo, editorial.lottery, rules).text,
    descricao: renderText(conteudo.descricao, editorial.lottery, rules).text,
    secoes,
    palavras,
    minimo: MIN_WORDS[page],
  };
}

/** Renderiza o FAQ (perguntas-frequentes) com as respostas resolvidas. */
export interface FaqRenderizada {
  titulo: string;
  descricao: string;
  perguntas: { pergunta: string; resposta: string }[];
}

export function renderizarFaq(editorial: Editorial, rules: LotteryRules): FaqRenderizada {
  const conteudo = editorial.paginas['perguntas-frequentes'];
  if (conteudo === undefined) {
    return { titulo: '', descricao: '', perguntas: [] };
  }
  return {
    titulo: renderText(conteudo.titulo, editorial.lottery, rules).text,
    descricao: renderText(conteudo.descricao, editorial.lottery, rules).text,
    perguntas: conteudo.perguntas.map((p) => ({
      pergunta: renderText(p.pergunta, editorial.lottery, rules).text,
      resposta: renderText(p.resposta, editorial.lottery, rules).text,
    })),
  };
}
