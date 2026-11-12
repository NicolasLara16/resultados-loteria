/**
 * Helpers de formatação puros da UI (docs/09 P7, docs/10 §3.4):
 * - datas são SEMPRE strings `YYYY-MM-DD`; nunca `new Date` na UI (fuso UTC
 *   viraria o dia anterior);
 * - valores monetários chegam em CENTAVOS inteiros (D27) e são formatados
 *   dividindo por 100, sem aritmética de ponto flutuante fora da divisão.
 */

/** `6` → `"06"` (D13: padStart é responsabilidade exclusiva da UI). */
export function padDezena(n: number): string {
  return String(n).padStart(2, '0');
}

/** `78726100` (centavos) → `"R$ 787.261,00"`. */
export function formatBRLFromCents(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

/** Inteiro com agrupamento pt-BR: `1687` → `"1.687"`. */
export function formatInt(n: number): string {
  return new Intl.NumberFormat('pt-BR').format(n);
}

/** `"2025-09-13"` → `"13/09/2025"` (split puro, sem Date — P7). */
export function formatDateBR(iso: string): string {
  const partes = iso.split('-');
  if (partes.length !== 3) return iso;
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}
