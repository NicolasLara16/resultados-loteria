/**
 * Cenário CONFERIDOR (docs/18 §2.7 L3; docs/28): rota CARA — SSR por
 * request (nonce de CSP), com rate limit R1 de 60 req/min por IP na borda
 * (docs/21 §5) e limiar equivalente na origem (`RATE_LIMIT_CONFERIR_PER_MINUTE`).
 *
 * IMPORTANTE — R1 e honestidade do teste: o script NÃO burla rate limit
 * (nem troca IP/token/identidade). A carga roda contra um AMBIENTE DE TESTE
 * com o teto do rate limit ALTO (padrão do runner de teste do projeto:
 * `RATE_LIMIT_API_PER_MINUTE=100000 RATE_LIMIT_CONFERIR_PER_MINUTE=100000` —
 * commit deedf39). Assim medimos a CAPACIDADE do SSR; o comportamento do
 * 429 já é provado nos testes E2E (docs/20 §7.3) e não é objetivo aqui.
 *
 * Uso:
 *   BASE_URL=http://127.0.0.1:3000 \
 *     K6_CONFERIR="/conferir, /mega-sena/conferir" \
 *     k6 run tests/load/k6/cenario-conferidor.js
 * Aceite (docs/18 §2.7 L3): p95 < 400 ms até 100 rps; REGISTRAR o rps
 * máximo com p95 < 1 s (a decisão doc/20 §4 usa esse número).
 */

import {
  baseUrlObrigatoria,
  getChecado,
  opcoesBase,
  resumoJson,
  thresholdsDe,
} from './lib/base.js';

const BASE_URL = baseUrlObrigatoria(__ENV);

const ROTAS = (__ENV.K6_CONFERIR ?? '/conferir,/mega-sena/conferir')
  .split(',')
  .map((r) => r.trim())
  .filter(Boolean)
  .map((r) => `${BASE_URL}${r.startsWith('/') ? r : `/${r}`}`);

export const options = opcoesBase({
  thresholds: {
    ...thresholdsDe(400, 0.001), // L3: p95 < 400 ms
    'http_req_duration{perfil:conferidor}': ['p(99)<1000'], // registro: p99 < 1 s
  },
  scenarios: {
    conferidor: {
      // 20 → 50 → 100 → 150 rps, 60 s por degrau (docs/20 §3 L3).
      executor: 'ramping-arrival-rate',
      startRate: 0,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: 400,
      stages: [
        { duration: '60s', target: 20 },
        { duration: '60s', target: 50 },
        { duration: '60s', target: 100 },
        { duration: '60s', target: 150 },
      ],
    },
  },
});

export function setup() {
  for (const url of ROTAS) {
    getChecado(url, 'warmup'); // valida 200 antes da carga
  }
}

export default function rodaConferidor() {
  const alvo = ROTAS[Math.floor(Math.random() * ROTAS.length)];
  getChecado(alvo, 'conferidor');
}

export const handleSummary = resumoJson('test-results/k6/cenario-conferidor.json');
