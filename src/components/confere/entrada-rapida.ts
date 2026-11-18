/**
 * Parser puro da ENTRADA RÁPIDA (MV2-05c, docs/19 §6.4): "Digitar ou colar
 * dezenas" — aceita dezenas separadas por espaços/vírgulas/qualquer não
 * dígito (`04 12 23`) OU coladas em pares de 2 dígitos (`041223`).
 *
 * - 100% EM MEMÓRIA no cliente (P1/D21): nada vai a URL, storage, rede ou
 *   log; a string vive apenas no estado do input e na seleção do volante.
 * - A validação estrutural (repetição, limite) é do motor via `rules`;
 *   aqui só se valida formato/universo para dar feedback em aria-live.
 * - O "00" da Lotomania é 0 (D13): par "00" → 0.
 */

export type EntradaRapidaResultado = { ok: true; dezenas: number[] } | { ok: false; erro: string };

/** Dígito par a par: "041223" → [4, 12, 23]; "00" → 0 (D13). */
function paresDeDigitos(digitos: string): number[] {
  const pares: number[] = [];
  for (let i = 0; i < digitos.length; i += 2) {
    pares.push(Number(digitos.slice(i, i + 2)));
  }
  return pares;
}

/**
 * Analisa a entrada e devolve dezenas únicas e ordenadas, ou um erro em
 * linguagem de leigo (pronto para aria-live). NÃO valida quantidade mínima
 * — a aposta parcial é permitida (o painel mostra o que falta).
 *
 * TETO ANTECIPADO (auditor-seg, BAIXO/robustez docs/13): antes de QUALQUER
 * processamento (trim/split/join/map), recusa entradas acima de
 * {@link ENTRADA_MAX_CARACTERES} caracteres e, logo após o split (que é
 * limitado pelo teto de caracteres), mais de {@link ENTRADA_MAX_TOKENS}
 * grupos de dígitos — colar texto gigante não pode travar o navegador local.
 * No erro, a seleção já marcada NÃO é tocada (quem chama só mostra o aviso).
 */
export const ENTRADA_MAX_CARACTERES = 2000;
export const ENTRADA_MAX_TOKENS = 300;

export function parseEntradaRapida(
  texto: string,
  universe: { min: number; max: number },
  maxDezenas: number,
): EntradaRapidaResultado {
  // 1) Teto de caracteres no texto BRUTO (antes de trim/split/join/map).
  if (texto.length > ENTRADA_MAX_CARACTERES) {
    return {
      ok: false,
      erro: `A entrada é muito longa (o limite é de ${ENTRADA_MAX_CARACTERES} caracteres). Cole menos dezenas por vez — a aposta já marcada continua.`,
    };
  }

  const limpo = texto.trim();
  if (limpo === '') {
    return { ok: false, erro: 'Digite ou cole as dezenas para aplicar.' };
  }

  // O split é seguro: a entrada já tem no máximo 2000 caracteres.
  const tokens = limpo.split(/[^0-9]+/).filter((t) => t !== '');

  // 2) Teto de grupos de dígitos (antes de join/map).
  if (tokens.length > ENTRADA_MAX_TOKENS) {
    return {
      ok: false,
      erro: `São muitas dezenas de uma vez (o limite é de ${ENTRADA_MAX_TOKENS}). Cole uma quantidade menor — a aposta já marcada continua.`,
    };
  }
  if (tokens.length === 0) {
    return { ok: false, erro: 'Digite ou cole as dezenas para aplicar.' };
  }

  const digitos = tokens.join('');

  let brutas: number[];
  if (tokens.length > 1) {
    // Separadores explícitos: cada token é 1 ou 2 dígitos.
    if (tokens.some((t) => t.length > 2)) {
      return {
        ok: false,
        erro: 'Use dezenas de 2 dígitos (ex.: 04 12 23) separadas por espaço ou vírgula.',
      };
    }
    brutas = tokens.map((t) => Number(t));
  } else if (digitos.length > 2) {
    // Coladas: precisa vir em pares de 2 dígitos (00–99).
    if (digitos.length % 2 !== 0) {
      return {
        ok: false,
        erro: 'Cole as dezenas em pares de 2 dígitos (ex.: 041223 = 04, 12, 23).',
      };
    }
    brutas = paresDeDigitos(digitos);
  } else {
    brutas = [Number(digitos)];
  }

  const fora = brutas.filter((n) => !Number.isInteger(n) || n < universe.min || n > universe.max);
  if (fora.length > 0) {
    const exemplo = fora
      .slice(0, 3)
      .map((n) => String(n).padStart(2, '0'))
      .join(', ');
    return {
      ok: false,
      erro: `Dezena fora da faixa permitida (${universe.min} a ${universe.max}): ${exemplo}${fora.length > 3 ? '…' : ''}.`,
    };
  }

  const unicas = [...new Set(brutas)].sort((a, b) => a - b);
  if (unicas.length > maxDezenas) {
    return {
      ok: false,
      erro: `A entrada tem ${unicas.length} dezenas; marque no máximo ${maxDezenas}.`,
    };
  }
  return { ok: true, dezenas: unicas };
}
