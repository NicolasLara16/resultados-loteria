/**
 * Registro de fatos editoriais (V1, docs/07 §15, D64): espelho em código do
 * registro verificado nas páginas oficiais da CAIXA em 2026-11-23.
 *
 * - A FONTE DE VERDADE é o docs/07 §15 (trecho, sha256, data). Este arquivo
 *   só replica `factId`, modalidade, status, fonte e os VALORES que a copy
 *   pode interpolar. O teste `facts.test.ts` garante a sincronia: mesmos
 *   ids, mesmos status e mesmas URLs do documento.
 * - Fato `BLOQUEADO` nunca é interpolado nem citado em página pública (o
 *   validador do editorial rejeita, D64/D65).
 * - Valores são TEXTO já no formato oficial pt-BR ("R$ 6,00", "90 dias"):
 *   a copy interpola `{{fato:MS-09.prazo}}` em vez de escrever o número.
 *
 * Domínio puro (sem Next/React): usado pelo validador e pelas páginas.
 */

import type { LotteryId } from './types';

export type FactStatus = 'VERIFICADO' | 'BLOQUEADO';

export interface EditorialFact {
  id: string;
  lottery: LotteryId;
  status: FactStatus;
  /** Resumo do fato (o texto literal conferido está no docs/07 §15). */
  statement: string;
  /** URL oficial lida (docs/01 §7). */
  sourceUrl: string;
  /** Data da leitura (YYYY-MM-DD). */
  verifiedAt: string;
  /** Valores interpoláveis (só em fatos VERIFICADOS). */
  values: Readonly<Record<string, string>>;
}

const B = 'https://loterias.caixa.gov.br/Paginas';
const F1 = `${B}/Mega-Sena.aspx`;
const F2 = `${B}/Lotofacil.aspx`;
const F3 = `${B}/Quina.aspx`;
const F4 = `${B}/Lotomania.aspx`;
const F5 = `${B}/regras-sorteios.aspx`;
const AT = '2026-11-23';

function f(
  id: string,
  lottery: LotteryId,
  status: FactStatus,
  sourceUrl: string,
  statement: string,
  values: Record<string, string> = {},
): EditorialFact {
  return Object.freeze({
    id,
    lottery,
    status,
    statement,
    sourceUrl,
    verifiedAt: AT,
    values: Object.freeze(values),
  });
}

/** Registro (ordem do docs/07 §15). */
export const FACTS: readonly EditorialFact[] = Object.freeze([
  // --- Mega-Sena (F1) ---
  f('MS-01', 'megasena', 'VERIFICADO', F1, 'Marque de 6 a 20 números dentre os 60.', {
    min: '6',
    max: '20',
    universo: '60',
  }),
  f('MS-02', 'megasena', 'VERIFICADO', F1, 'Aposta mínima (6 números): R$ 6,00.', {
    preco: 'R$ 6,00',
    dezenas: '6',
  }),
  f('MS-03', 'megasena', 'VERIFICADO', F1, 'Faixas: 6, 5 e 4 acertos.', { faixas: '6, 5 e 4' }),
  f('MS-04', 'megasena', 'VERIFICADO', F1, 'Teimosinha: 2, 3, 4, 6, 8, 9 ou 12 concursos.', {
    opcoes: '2, 3, 4, 6, 8, 9 ou 12',
  }),
  f('MS-05', 'megasena', 'VERIFICADO', F1, 'Surpresinha: o sistema escolhe os números.'),
  f('MS-06', 'megasena', 'VERIFICADO', F1, 'Bolão: mínimos, cotas e tarifa.', {
    minimo: 'R$ 18,00',
    cota: 'R$ 7,00',
    cotasMin: '2',
    cotasMax: '100',
    apostasMax: '10',
    tarifa: '35%',
  }),
  f('MS-07', 'megasena', 'VERIFICADO', F1, 'Prêmio bruto e rateio por faixa.', {
    bruto: '43,79%',
    sena: '40%',
    quina: '10%',
    quadra: '10%',
    final05: '25%',
    especial: '15%',
  }),
  f('MS-08', 'megasena', 'VERIFICADO', F1, 'Sem acertador, acumula na mesma faixa.'),
  f('MS-09', 'megasena', 'VERIFICADO', F1, 'Prêmios prescrevem 90 dias após o sorteio.', {
    prazo: '90 dias',
  }),
  f('MS-10', 'megasena', 'VERIFICADO', F1, 'Mega da Virada: vendas, rateio e acumulação.', {
    vendas: 'novembro e dezembro',
    sena: '90%',
    quina: '5%',
    quadra: '5%',
  }),
  f('MS-11', 'megasena', 'VERIFICADO', F1, 'Concurso especial Mega 30 Anos.', {
    nome: 'Mega 30 Anos',
  }),
  f('MS-12', 'megasena', 'BLOQUEADO', F1, 'Data do sorteio da Mega da Virada.'),
  f('MS-13', 'megasena', 'BLOQUEADO', F1, 'Dias e horários fixos de sorteio (X2).'),
  // --- Lotofácil (F2) ---
  f('LF-01', 'lotofacil', 'VERIFICADO', F2, 'Marque entre 15 e 20 números dentre os 25.', {
    min: '15',
    max: '20',
    universo: '25',
  }),
  f('LF-02', 'lotofacil', 'VERIFICADO', F2, 'Aposta mínima (15 números): R$ 3,50.', {
    preco: 'R$ 3,50',
    dezenas: '15',
  }),
  f('LF-03', 'lotofacil', 'VERIFICADO', F2, 'Faixas: 15, 14, 13, 12 e 11 acertos.', {
    faixas: '15, 14, 13, 12 e 11',
  }),
  f('LF-04', 'lotofacil', 'VERIFICADO', F2, 'Teimosinha: 2 a 24 concursos.', {
    opcoes: '2, 3, 4, 6, 8, 9, 12, 18 ou 24',
  }),
  f('LF-05', 'lotofacil', 'VERIFICADO', F2, 'Bolão: mínimos, cotas e tarifa.', {
    minimo: 'R$ 14,00',
    cota: 'R$ 4,50',
    tarifa: '35%',
  }),
  f('LF-06', 'lotofacil', 'VERIFICADO', F2, 'Prêmios fixos de 11, 12 e 13 acertos.', {
    onze: 'R$ 7,00',
    doze: 'R$ 14,00',
    treze: 'R$ 35,00',
  }),
  f('LF-07', 'lotofacil', 'VERIFICADO', F2, 'Rateio do restante (e nos concursos de final 0).', {
    quinze: '62%',
    quatorze: '13%',
    final0: '10%',
    especial: '15%',
    quinzeFinal0: '72%',
  }),
  f('LF-08', 'lotofacil', 'VERIFICADO', F2, 'Sem ganhador, acumula na faixa de 15 acertos.'),
  f('LF-09', 'lotofacil', 'VERIFICADO', F2, 'Prêmios prescrevem 90 dias após o sorteio.', {
    prazo: '90 dias',
  }),
  f('LF-10', 'lotofacil', 'VERIFICADO', F2, 'Sorteio Especial da Independência em setembro.', {
    mes: 'setembro',
  }),
  f('LF-11', 'lotofacil', 'BLOQUEADO', F2, 'Dias e horários de sorteio (X2).'),
  // --- Quina (F3) ---
  f('QN-01', 'quina', 'VERIFICADO', F3, 'Aposte de 5 a 15 números dentre os 80.', {
    min: '5',
    max: '15',
    universo: '80',
  }),
  f('QN-02', 'quina', 'VERIFICADO', F3, 'Aposta de 5 números: R$ 3,00.', {
    preco: 'R$ 3,00',
    dezenas: '5',
  }),
  f('QN-03', 'quina', 'VERIFICADO', F3, 'Faixas: 5, 4, 3 e 2 acertos.', { faixas: '5, 4, 3 e 2' }),
  f('QN-04', 'quina', 'VERIFICADO', F3, 'Teimosinha: 3 a 24 concursos.', {
    opcoes: '3, 6, 12, 18 ou 24',
  }),
  f('QN-05', 'quina', 'VERIFICADO', F3, 'Bolão: mínimos, cotas e tarifa.', {
    minimo: 'R$ 15,00',
    cota: 'R$ 4,00',
    cotasMin: '2',
    cotasMax: '50',
    apostasMax: '10',
    tarifa: '35%',
  }),
  f('QN-06', 'quina', 'VERIFICADO', F3, 'Prêmio bruto e rateio por faixa.', {
    bruto: '43,79%',
    quina: '35%',
    quadra: '15%',
    terno: '10%',
    duque: '10%',
    especiais: '15%',
    final5: '15%',
  }),
  f('QN-07', 'quina', 'VERIFICADO', F3, 'Sem acertador, acumula na mesma faixa.'),
  f('QN-08', 'quina', 'VERIFICADO', F3, 'Prêmios prescrevem 90 dias após o sorteio.', {
    prazo: '90 dias',
  }),
  f('QN-09', 'quina', 'VERIFICADO', F3, 'Quina de São João.', {
    dia: '24 de junho',
    quina: '65%',
    quadra: '15%',
    terno: '10%',
    duque: '10%',
  }),
  f('QN-10', 'quina', 'BLOQUEADO', F3, 'Dias e horários fixos de sorteio (X2).'),
  // --- Lotomania (F4/F5) ---
  f('LM-01', 'lotomania', 'VERIFICADO', F4, 'Marque 50; sorteio de 20, bolas de 00 a 99.', {
    marcados: '50',
    sorteados: '20',
    universo: '00 a 99',
  }),
  f('LM-02', 'lotomania', 'VERIFICADO', F4, 'Preço único: R$ 3,00.', { preco: 'R$ 3,00' }),
  f('LM-03', 'lotomania', 'VERIFICADO', F4, 'Faixas: 20, 19, 18, 17, 16, 15 e 0 acertos.', {
    faixas: '20, 19, 18, 17, 16, 15 e 0',
  }),
  f('LM-04', 'lotomania', 'VERIFICADO', F4, 'Teimosinha: 2 a 12 concursos.', {
    opcoes: '2, 3, 4, 6, 8, 9 ou 12',
  }),
  f('LM-05', 'lotomania', 'VERIFICADO', F4, 'Aposta-espelho: os outros 50 números.', {
    outros: '50',
  }),
  f('LM-06', 'lotomania', 'VERIFICADO', F4, 'Prêmio bruto e rateio por faixa.', {
    bruto: '43,79%',
    f20: '45%',
    f19: '16%',
    f18: '10%',
    f17: '7%',
    f16: '7%',
    f15: '7%',
    f0: '8%',
  }),
  f('LM-07', 'lotomania', 'VERIFICADO', F4, 'Acumulação (0 acertos → 1ª faixa).'),
  f('LM-08', 'lotomania', 'VERIFICADO', F4, 'Probabilidades oficiais por faixa.', {
    p20: '1/11.372.635',
    p19: '1/352.551',
    p18: '1/24.235',
    p17: '1/2.776',
    p16: '1/472',
    p15: '1/112',
    p0: '1/11.372.635',
  }),
  f('LM-09', 'lotomania', 'BLOQUEADO', F4, 'Prazo de prescrição (não consta na página).'),
  f('LM-10', 'lotomania', 'BLOQUEADO', F4, 'Bolão da Lotomania (não consta na página).'),
  f('LM-11', 'lotomania', 'BLOQUEADO', F4, 'Dias e horários fixos de sorteio (X2).'),
]);

/** Fontes secundárias usadas por fatos (ex.: LM-01 também em regras-sorteios). */
export const FACT_EXTRA_SOURCES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'LM-01': [F5],
});

const BY_ID = new Map(FACTS.map((fact) => [fact.id, fact]));

/** Fato pelo id exato, ou `undefined`. */
export function getFact(id: string): EditorialFact | undefined {
  return BY_ID.get(id);
}
