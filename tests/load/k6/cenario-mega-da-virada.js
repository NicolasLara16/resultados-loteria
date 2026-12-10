/**
 * Cenário MEGA DA VIRADA (docs/18 §2.7 L2; docs/28): pico de fim de ano —
 * **50 mil req/min ≈ 830 rps** sustentados, "sem CDN" na frente da origem.
 *
 * Rampa curta + SUSTENTAÇÃO LONGA (5 min, docs/18 §2.7 L2) sobre a mistura
 * realista da L5 (70 % hub/concurso, 20 % conferidor, 10 % histórico).
 * Diferença para o pico pós-sorteio: duração da sustentação (300 s vs 120 s)
 * — é a L2 que expõe vazamento de memória/RSS (docs/18 §2.7: "RSS estável").
 *
 * Uso:
 *   BASE_URL=http://127.0.0.1:3000 \
 *     K6_CONCURSOS="mega-sena:3084,lotofacil:3826,quina:7164,lotomania:2997" \
 *     k6 run tests/load/k6/cenario-mega-da-virada.js
 * Aceite (docs/18 §2.7 L2): p95 < 500 ms, erros < 0,1 %; memória < 2 GB
 * (docker stats --no-stream a cada 2 s; docs/20 §2).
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
    saco.push(
      ...Array(2).fill({ url: `${BASE_URL}/${slug}`, tag: 'hub' }),
      ...Array(2).fill({ url: `${BASE_URL}/${slug}/concurso/${numero}`, tag: 'concurso' }),
      { url: `${BASE_URL}/${slug}/historico`, tag: 'historico' },
    );
  }
  return { saco, conferidor: `${BASE_URL}/conferir` };
}

export const options = opcoesBase({
  thresholds: thresholdsDe(500, 0.001), // L2: p95 < 500 ms, erros < 0,1 %
  scenarios: {
    mega_da_virada: perfilDeRps(__ENV, 830, 60, 300, 250, 800), // rampa 60 s + sustentação 300 s
  },
});

export function setup() {
  const alvos = misturaL5(__ENV);
  const quentes = [...alvos.saco, { url: alvos.conferidor, tag: 'conferidor' }];
  for (const { url } of quentes) {
    getChecado(url, 'warmup');
  }
  return alvos;
}

export default function rodaMegaDaVirada(alvos) {
  if (Math.random() < 0.2) {
    getChecado(alvos.conferidor, 'conferidor');
    return;
  }
  const alvo = alvos.saco[Math.floor(Math.random() * alvos.saco.length)];
  getChecado(alvo.url, alvo.tag);
}

export const handleSummary = resumoJson('test-results/k6/cenario-mega-da-virada.json');
