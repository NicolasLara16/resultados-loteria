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
 */
export function parseEntradaRapida(
  texto: string,
  universe: { min: number; max: number },
  maxDezenas: number,
): EntradaRapidaResultado {
  const limpo = texto.trim();
  if (limpo === '') {
    return { ok: false, erro: 'Digite ou cole as dezenas para aplicar.' };
  }

  const tokens = limpo.split(/[^0-9]+/).filter((t) => t !== '');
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
