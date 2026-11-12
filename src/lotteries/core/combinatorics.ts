/**
 * Combinatória exata do domínio de loterias (docs/00 §4 / D14, docs/07 §13).
 *
 * Domínio PURO: nenhuma dependência além do TS/JS nativo.
 *
 * - `C(n, k)` é calculado com BigInt pelo método multiplicativo: o produto
 *   parcial do passo `i` é exatamente `C(n−k+i, i)` (um inteiro), e cada
 *   divisão por `i` é exata — não há perda de precisão em nenhum passo.
 * - A versão `combinations` devolve `number` e FALHA FECHADA
 *   (`RangeError`) se o resultado não for um inteiro seguro; para valores
 *   maiores use `combinationsBig` (ex.: `C(100, 50)` ≈ 1,009 × 10²⁹).
 * - `winCounts` é o cálculo analítico de prêmios de aposta múltipla (D14):
 *   aposta de `n` dezenas com `k` acertos rende, na faixa de `h` acertos,
 *   `C(k, h) × C(n−k, g−h)` prêmios, com `g` = tamanho do jogo simples
 *   (`rules.pick.min`) — NÃO o tamanho do sorteio (R1). NÃO expande jogos em
 *   runtime; a expansão (`expandBet`) é oráculo de teste e fica fora do
 *   runtime (D14).
 */

import type { Bet, LotteryRules } from './types';

/** C(n, k) exato em BigInt. */
export function combinationsBig(n: number, k: number): bigint {
  if (!Number.isInteger(n) || !Number.isInteger(k)) {
    throw new RangeError(`C(n,k): argumentos devem ser inteiros (n=${n}, k=${k})`);
  }
  if (n < 0 || k < 0) {
    throw new RangeError(`C(n,k): argumentos não-negativos exigidos (n=${n}, k=${k})`);
  }
  if (k > n) {
    throw new RangeError(`C(n,k): k > n é indefinido (n=${n}, k=${k})`);
  }
  const kk = Math.min(k, n - k); // C(n,k) = C(n,n-k); menor caminho
  let result = 1n;
  for (let i = 1; i <= kk; i++) {
    // O produto parcial é C(n-kk+i, i): inteiro exato; a divisão é exata.
    result = (result * BigInt(n - kk + i)) / BigInt(i);
  }
  return result;
}

/**
 * C(n, k) exato como `number`. Falha fechada se o resultado não couber em um
 * inteiro seguro (JavaScript); nesse caso use `combinationsBig`.
 */
export function combinations(n: number, k: number): number {
  const big = combinationsBig(n, k);
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(
      `C(${n},${k}) = ${big} excede Number.MAX_SAFE_INTEGER; use combinationsBig`,
    );
  }
  return Number(big);
}

/** Uma faixa do desdobramento analítico: `hits` acertos → `count` prêmios. */
export interface WinCount {
  hits: number;
  count: number;
}

/**
 * Desdobramento analítico por faixa (D14): dado um jogo múltiplo de
 * `betSize` dezenas com `hits` acertos contra um jogo simples de `gameSize`
 * dezenas, devolve, para cada faixa pedida em `tierHits`, quantos prêmios a
 * aposta rende nessa faixa:
 * `C(hits, h) × C(betSize − hits, gameSize − h)`.
 *
 * IMPORTANTE (R1): `gameSize` é o tamanho do JOGO SIMPLES (`rules.pick.min`),
 * NÃO o tamanho do sorteio. Diferem em Lotomania (jogo 50, sorteio 20) e
 * Timemania (jogo 10, sorteio 7): a aposta simples dessas modalidades é
 * inteira (n = gameSize) e rende exatamente a faixa igual a `hits` —
 * count(h) = C(hits,h) × C(0, gameSize−h) = 1 se h = hits, senão 0.
 * Na Mega-Sena (jogo 6, sorteio 6) e Lotofácil (15, 15) os dois coincidem.
 *
 * Faixas impossíveis (h > hits, ou o complemento não fecha o jogo) rendem 0.
 * Os argumentos devem representar um caso real (0 ≤ hits ≤ betSize e
 * hits ≤ gameSize); caso contrário, `RangeError` (falha fechada).
 */
export function winCounts(
  betSize: number,
  hits: number,
  gameSize: number,
  tierHits: readonly number[],
): WinCount[] {
  if (!Number.isInteger(betSize) || betSize <= 0) {
    throw new RangeError(`winCounts: betSize deve ser inteiro positivo (${betSize})`);
  }
  if (!Number.isInteger(hits) || hits < 0 || hits > betSize) {
    throw new RangeError(
      `winCounts: 0 ≤ hits ≤ betSize exigido (hits=${hits}, betSize=${betSize})`,
    );
  }
  if (!Number.isInteger(gameSize) || gameSize <= 0) {
    throw new RangeError(`winCounts: gameSize deve ser inteiro positivo (${gameSize})`);
  }
  if (hits > gameSize) {
    throw new RangeError(
      `winCounts: hits > gameSize é impossível (hits=${hits}, gameSize=${gameSize})`,
    );
  }
  return tierHits.map((h) => {
    if (!Number.isInteger(h) || h < 0) {
      throw new RangeError(`winCounts: faixa h deve ser inteiro não-negativo (${h})`);
    }
    const complement = gameSize - h;
    const feasible = h <= hits && complement >= 0 && complement <= betSize - hits;
    if (!feasible) {
      return { hits: h, count: 0 };
    }
    const count = combinationsBig(hits, h) * combinationsBig(betSize - hits, complement);
    if (count > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new RangeError(
        `winCounts: C(${hits},${h}) × C(${betSize - hits},${complement}) = ${count} ` +
          'excede Number.MAX_SAFE_INTEGER',
      );
    }
    return { hits: h, count: Number(count) };
  });
}

/**
 * Oráculo de teste (D14): expande uma aposta numérica em TODOS os jogos
 * simples de `pick.min` dezenas, em ordem lexicográfica das dezenas
 * (crescente). NÃO é usado em runtime — serve só para os testes de
 * propriedade conferirem o cálculo analítico de `winCounts`.
 *
 * Usa apenas `bet.numbers` (sem mutar a entrada). Aposta com `columns`
 * (Super Sete) não é expansível por dezenas: falha fechada.
 */
export function expandBet(bet: Bet, rules: LotteryRules): Bet[] {
  if (bet.columns !== undefined) {
    throw new RangeError('expandBet: expansão por colunas (Super Sete) não suportada no oráculo');
  }
  const picked = [...bet.numbers].sort((a, b) => a - b);
  const k = rules.pick.min;
  if (picked.length < k) {
    throw new RangeError(`expandBet: aposta com ${picked.length} dezenas < pick.min (${k})`);
  }
  const games: Bet[] = [];
  const indices = Array.from({ length: k }, (_, i) => i);
  const at = (index: number): number => {
    const value = picked[index];
    if (value === undefined) {
      throw new RangeError('expandBet: índice fora da aposta (bug interno do oráculo)');
    }
    return value;
  };
  while (true) {
    games.push({ numbers: indices.map(at) });
    // Próxima combinação em ordem lexicográfica de índices.
    let i = k - 1;
    while (i >= 0 && indices[i] === picked.length - k + i) {
      i -= 1;
    }
    if (i < 0) break;
    const current = indices[i];
    if (current === undefined) {
      throw new RangeError('expandBet: índice fora da aposta (bug interno do oráculo)');
    }
    indices[i] = current + 1;
    for (let j = i + 1; j < k; j++) {
      const prev = indices[j - 1];
      if (prev === undefined) {
        throw new RangeError('expandBet: índice fora da aposta (bug interno do oráculo)');
      }
      indices[j] = prev + 1;
    }
  }
  return games;
}
