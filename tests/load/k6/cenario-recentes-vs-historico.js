/**
 * Cenário RECENTES vs HISTÓRICO (docs/18 §2.7 L1/L5; docs/28): compara o
 * mesmo tipo de página em estados de cache diferentes — o concurso RECENTE
 * tende a estar morno/revalidando (alterado pelo daemon), o ANTIGO é frio e
 * imutável; o hub e o histórico p.1 são os mais revalidados (60 s).
 *
 * Uso:
 *   BASE_URL=http://127.0.0.1:3000 K6_LOTERIA=mega-sena \
 *     K6_CONCURSO_RECENTE=3084 K6_CONCURSO_ANTIGO=3080 \
 *     k6 run tests/load/k6/cenario-recentes-vs-historico.js
 * Saída: thresholds SEPARADOS por tag (hub/recente/antigo/historico) para
 * comparar p50/p95/p99 de cada grupo no resumo JSON.
 */

import {
  baseUrlObrigatoria,
  getChecado,
  opcoesBase,
  resumoJson,
  thresholdsDe,
} from './lib/base.js';
import { perfilDeVus, urlsDeModalidade } from './lib/cenarios.js';

const BASE_URL = baseUrlObrigatoria(__ENV);
const { loteria, recente, antigo } = urlsDeModalidade(__ENV);

const GRUPOS = [
  { url: `${BASE_URL}/${loteria}`, tag: 'hub' },
  { url: `${BASE_URL}/${loteria}/concurso/${recente}`, tag: 'concurso-recente' },
  { url: `${BASE_URL}/${loteria}/concurso/${antigo}`, tag: 'concurso-antigo' },
  { url: `${BASE_URL}/${loteria}/historico`, tag: 'historico' },
];

export const options = opcoesBase({
  thresholds: {
    ...thresholdsDe(200, 0.001),
    // Comparação por grupo (p95 por tipo de página; acima do aceito L1
    // (200 ms) para concurso/movimento recente, sem abortar o cenário inteiro):
    'http_req_duration{perfil:hub}': ['p(95)<200'],
    'http_req_duration{perfil:concurso-recente}': ['p(95)<300'],
    'http_req_duration{perfil:concurso-antigo}': ['p(95)<200'],
    'http_req_duration{perfil:historico}': ['p(95)<300'],
  },
  scenarios: { recentes_vs_historico: perfilDeVus(__ENV) },
});

export function setup() {
  for (const { url } of GRUPOS) {
    getChecado(url, 'warmup');
  }
}

export default function rodaRecentesVsHistorico() {
  const alvo = GRUPOS[Math.floor(Math.random() * GRUPOS.length)];
  getChecado(alvo.url, alvo.tag);
}

export const handleSummary = resumoJson('test-results/k6/cenario-recentes-vs-historico.json');
