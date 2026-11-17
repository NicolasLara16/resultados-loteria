/**
 * Mês da Sorte da Dia de Sorte (docs/12 §2.7, D15): tabela FIXA do calendário
 * (1 = janeiro … 12 = dezembro), domínio PURO e importável pelo cliente
 * (pílulas Jan–Dez do volante, docs/12 §9.1).
 *
 * - O adapter (3.2-3) mapeia o RÓTULO do payload oficial
 *   (`nomeTimeCoracaoMesSorte`, ex.: `"Março"`) para 1–12 por esta tabela:
 *   normaliza com NFD (decompõe acentos/cedilha), remove as marcas de
 *   diacrítico e ignora caixa/espaços. Rótulo desconhecido NUNCA vira mês
 *   "0" ou "1" silencioso: `monthIdFromLabel` lança (falha fechada) e o
 *   adapter converte em `ConsistencyError` (docs/12 §2.7).
 * - A conferência compara IDS, nunca strings (D15).
 */

/** Os 12 meses do calendário, na ordem oficial do volante (1–12). */
export const MONTHS: readonly { id: number; label: string }[] = Object.freeze(
  [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ].map((label, index) => ({ id: index + 1, label })),
);

/**
 * Normaliza um rótulo de mês para a chave da tabela: NFD, sem marcas de
 * diacrítico (acentos e cedilha), sem espaços extras e em minúsculas.
 * Ex.: "Março" → "marco"; "JANEIRO" → "janeiro".
 */
export function normalizeMonthLabel(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Rótulo do payload oficial → id 1–12 (D15). Aceita variações de acento,
 * cedilha e caixa ("Março", "marco", "MARCO"). Rótulo vazio, desconhecido
 * ou não-textual lança `RangeError` (falha fechada — docs/12 §2.7: rótulo
 * desconhecido é inconsistência, nunca um mês "aproximado").
 */
export function monthIdFromLabel(label: string): number {
  const key = typeof label === 'string' ? normalizeMonthLabel(label) : '';
  const month = MONTHS.find((m) => normalizeMonthLabel(m.label) === key);
  if (month === undefined) {
    throw new RangeError(
      `monthIdFromLabel: rótulo de mês desconhecido (${JSON.stringify(
        typeof label === 'string' ? label : String(label),
      )})`,
    );
  }
  return month.id;
}

/** Rótulo pt-BR completo do mês `id` (1–12); id inválido lança `RangeError`. */
export function monthLabel(id: number): string {
  if (!Number.isInteger(id) || id < 1 || id > 12) {
    throw new RangeError(`monthLabel: id do mês deve ser 1–12 (${String(id)})`);
  }
  const month = MONTHS[id - 1];
  if (month === undefined) {
    throw new RangeError(`monthLabel: mês ${String(id)} ausente da tabela (bug interno)`);
  }
  return month.label;
}
