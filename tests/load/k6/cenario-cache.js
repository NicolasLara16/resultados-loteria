/**
 * Cenário CACHE (docs/18 §2.7 L1; docs/28): home, hubs, concurso recente e
 * histórico p.1 das modalidades habilitadas — JÁ QUENTES (L0 embutido no
 * `setup()`: 1 GET por URL gera o ISR antes da carga) + rotas de estáticos.
 *
 * Uso (binário ou docker — docs/28 §2):
 *   BASE_URL=http://127.0.0.1:3000 K6_CENARIO=500 \
 *     K6_CONCURSOS="mega-sena:3084,lotofacil:3826,quina:7164,lotomania:2997" \
 *     k6 run tests/load/k6/cenario-cache.js
 * Aceite (docs/18 §2.7 L1): p95 < 200 ms, 0 erros, RSS estável (docker stats).
 */

import {
  baseUrlObrigatoria,
  getChecado,
  opcoesBase,
  resumoJson,
  thresholdsDe,
} from './lib/base.js';
import { perfilDeVus } from './lib/cenarios.js';

const BASE_URL = baseUrlObrigatoria(__ENV);

// Concurso mais recente por modalidade (snapshot em uso), "slug:numero,...".
function concursosPorModalidade(env) {
  const bruto = (env.K6_CONCURSOS ?? '').trim();
  if (bruto === '') {
    throw new Error(
      'K6_CONCURSOS é obrigatória no formato "slug:numero,slug:numero" ' +
        '(ex.: "mega-sena:3084,lotofacil:3826,quina:7164,lotomania:2997" — números do snapshot em uso).',
    );
  }
  return bruto.split(',').map((par) => {
    const [slug, numero] = par.split(':').map((s) => s.trim());
    if (!slug || !/^\d+$/.test(numero ?? '')) {
      throw new Error(`Par inválido em K6_CONCURSOS: "${par}" (use slug:numero).`);
    }
    return { slug, numero };
  });
}

function urlsQuentes(env) {
  const lista = [{ url: `${BASE_URL}/`, tag: 'home' }];
  for (const { slug, numero } of concursosPorModalidade(env)) {
    lista.push(
      { url: `${BASE_URL}/${slug}`, tag: 'hub' },
      { url: `${BASE_URL}/${slug}/concurso/${numero}`, tag: 'concurso' },
      { url: `${BASE_URL}/${slug}/historico`, tag: 'historico' },
    );
  }
  return lista;
}

export const options = opcoesBase({
  thresholds: thresholdsDe(200, 0.001), // L1: p95 < 200 ms, ~0 erros
  scenarios: { cache_quente: perfilDeVus(__ENV) },
});

export function setup() {
  const quentes = urlsQuentes(__ENV);
  for (const { url } of quentes) {
    getChecado(url, 'warmup'); // L0: gera o ISR de cada rota (docs/20 §3)
  }
  return quentes;
}

export default function rodaCache(quentes) {
  const alvo = quentes[Math.floor(Math.random() * quentes.length)];
  getChecado(alvo.url, alvo.tag);
}

export const handleSummary = resumoJson('test-results/k6/cenario-cache.json');
