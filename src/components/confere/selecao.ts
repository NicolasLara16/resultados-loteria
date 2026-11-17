/**
 * Helpers puros da seleção de dezenas do volante (docs/10 §3.2, docs/09 §5).
 * Toda a lógica aqui é testável sem DOM; o componente client só orquestra.
 */

/** Alterna uma dezena: adiciona se ausente (até o máximo), remove se presente. */
export function toggleDezena(selected: readonly number[], n: number, max: number): number[] {
  if (selected.includes(n)) return selected.filter((d) => d !== n);
  if (selected.length >= max) return [...selected]; // limite atingido: no-op
  return [...selected, n].sort((a, b) => a - b);
}

/** Limpa toda a seleção. */
export function limparSelecao(): number[] {
  return [];
}

/**
 * Complementa a seleção com dezenas ALEATÓRIAS até `min` (botão "Completar").
 * MV2-11 (docs/19 §6.4, UX-7): a fonte de aleatoriedade é INJETADA
 * (`randomInt(min, max)` inclusivo, baseada em crypto.getRandomValues no
 * cliente, como a Surpresinha) — NUNCA `Math.random()` no conferidor.
 */
export function completarSelecao(
  selected: readonly number[],
  min: number,
  universe: { min: number; max: number },
  randomInt: (min: number, max: number) => number,
): number[] {
  const faltam = min - selected.length;
  if (faltam <= 0) return [...selected];
  const novas = new Set(selected);
  while (novas.size < min) {
    novas.add(randomInt(universe.min, universe.max));
  }
  return [...novas].sort((a, b) => a - b);
}

/**
 * Navegação por teclado na grade (docs/10 §5.1): dado o índice atual e as
 * COLUNAS visuais do breakpoint, devolve o índice vizinho (ou o mesmo, se
 * sairia da grade). `colunas` = 6 (mobile) ou 10 (>= 480px, docs/02 §3.2).
 */
export function vizinhoGrade(
  indice: number,
  tecla: string,
  colunas: number,
  total: number,
): number {
  const linha = Math.floor(indice / colunas);
  const coluna = indice % colunas;
  switch (tecla) {
    case 'ArrowRight':
      return coluna < colunas - 1 && indice + 1 < total ? indice + 1 : indice;
    case 'ArrowLeft':
      return coluna > 0 ? indice - 1 : indice;
    case 'ArrowDown':
      return linha + 1 < Math.ceil(total / colunas) && indice + colunas < total
        ? indice + colunas
        : indice;
    case 'ArrowUp':
      return linha > 0 ? indice - colunas : indice;
    case 'Home':
      return linha * colunas;
    case 'End':
      return Math.min(linha * colunas + colunas - 1, total - 1);
    default:
      return indice;
  }
}
