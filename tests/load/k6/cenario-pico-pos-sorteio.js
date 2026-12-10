/**
 * Cenário PICO PÓS-SORTEIO (docs/18 §2.7 L2/L5; docs/28): rajada curta
 * imediatamente após a publicação de um concurso — a curva realista de
 * "resultado saiu, todo mundo abre o portal de uma vez".
 *
 * Perfis separados do Mega da Virada: rampa MAIS curta e sustentação
 * MENOR (pico de ~2 min) sobre a MESMA mistura realista da L5
 * (70 % hub/concurso, 20 % conferidor, 10 % histórico — docs/18 §2.7 L5).
 *
 * Uso:
 *   BASE_URL=http://127.0.0.1:3000 \
 *     K6_CONCURSOS="mega-sena:3084,lotofacil:3826,quina:7164,lotomania:2997" \
 *     k6 run tests/load/k6/cenario-pico-pos-sorteio.js
 * Aceite (docs/18 §2.7 L2/L5): p95 < 500 ms, erros < 0,1 %, memória < 2 GB.
 */

import {
  baseUrlObrigatoria,
  getChecado,
  opcoesBase,
  resumoJson,
  thresholdsDe,
} from './lib/base.js';
import { perfilDeRps } from './lib/cenarios.js';

const BASE_URL = baseUrlObrigatoria(__ENV);

// Mistura realista L5: pesos em frações de request (70/20/10).
function misturaL5(env) {
  const pares = (env.K6_CONCURSOS ?? '').trim();
  if (pares === '') {
    throw new Error(
      'K6_CONCURSOS é obrigatória ("slug:numero,slug:numero" — números do snapshot).',
    );
  }
  const modais = pares.split(',').map((p) => {
    const [slug, numero] = p.split(':').map((s) => s.trim());
    if (!slug || !/^\d+$/.test(numero ?? '')) throw new Error(`Par inválido: "${p}"`);
    return { slug, numero };
  });
  const saco = [];
  for (const { slug, numero } of modais) {
    // 70 % hub/concurso (dividido), 10 % histórico; conferidor entra na seleção ponderada (20 %).
    saco.push(
      ...Array(2).fill({ url: `${BASE_URL}/${slug}`, tag: 'hub' }),
      ...Array(2).fill({ url: `${BASE_URL}/${slug}/concurso/${numero}`, tag: 'concurso' }),
      { url: `${BASE_URL}/${slug}/historico`, tag: 'historico' },
    );
  }
  const conferidor = `${BASE_URL}/conferir`;
  return { saco, conferidor };
}

export const options = opcoesBase({
  thresholds: thresholdsDe(500, 0.001), // L2/L5: p95 < 500 ms, erros < 0,1 %
  scenarios: {
    pico_pos_sorteio: perfilDeRps(__ENV, 830, 30, 120, 200, 600), // rampa 30 s + sustentação 120 s
  },
});

export function setup() {
  const { saco, conferidor } = misturaL5(__ENV);
  const quentes = [...saco, { url: conferidor, tag: 'conferidor' }];
  for (const { url } of quentes) {
    getChecado(url, 'warmup');
  }
  return { saco, conferidor };
}

export default function rodaPicoPosSorteio(alvos) {
  // 70/20/10: 20 % das iterações vão ao conferidor (rota cara, nonce).
  if (Math.random() < 0.2) {
    getChecado(alvos.conferidor, 'conferidor');
    return;
  }
  const alvo = alvos.saco[Math.floor(Math.random() * alvos.saco.length)];
  getChecado(alvo.url, alvo.tag);
}

export const handleSummary = resumoJson('test-results/k6/cenario-pico-pos-sorteio.json');
