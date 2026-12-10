/**
 * Cenário ORIGEM (docs/18 §2.7 L4; docs/28): tempestade de REVALIDAÇÃO —
 * mede o custo de regeneração ISR na ORIGEM (sem CDN na frente).
 *
 * Mecânica honesta (sem burlar proteção e sem API especial):
 * 1. aquecimento (gera o ISR das rotas);
 * 2. espera de 61 s — atravessa a janela de `revalidate` (60 s, docs/17 §2.5);
 * 3. sustenta 200 VUs por 150 s: cada rota cuja janela expirou é
 *    REGENERADA sincronamente na origem no primeiro request — a latência
 *    desses requests É a medição de origem; o log do container conta as
 *    regenerações (1 por rota, critério L4).
 *
 * Sobre bypass por query/cabeçalho (decisão de desenho): a política de
 * chave de cache (docs/21 §3, C4/C5) IGNORA a query — `?x=aleatório` é
 * INOFENSIVO para a CDN, mas na ORIGEM (Next ISR) query também não faz
 * parte da chave: ela NÃO força regeneração. O único gatilho de
 * regeneração inofensivo é a expiração natural do `revalidate` (item 2).
 * O cabeçalho `Cache-Control: no-cache` do cliente não é honrado pelo ISR
 * self-hosted e portanto não é usado. Nada aqui burla WAF/rate limit.
 *
 * Aceite (docs/18 §2.7 L4): sem pico de erro; 1 regeneração por rota.
 */

import { sleep } from 'k6';

import {
  baseUrlObrigatoria,
  getChecado,
  opcoesBase,
  resumoJson,
  thresholdsDe,
} from './lib/base.js';

const BASE_URL = baseUrlObrigatoria(__ENV);

const ROTAS = [
  `${BASE_URL}/`,
  ...(__ENV.K6_MODALIDADES ?? 'mega-sena,lotofacil,quina,lotomania')
    .split(',')
    .flatMap((m) => [`${BASE_URL}/${m.trim()}`, `${BASE_URL}/${m.trim()}/historico`]),
];

export const options = opcoesBase({
  // p95 solto: regeneração é CARA por natureza; o aceite L4 é "sem pico de
  // erro" + regenerações contadas (1 por rota) no log do container.
  thresholds: thresholdsDe(5000, 0.001),
  // O setup() espera 61 s; o padrão do k6 (60 s) abortava sempre o cenário.
  setupTimeout: '120s',
  scenarios: {
    tempestade_revalidacao: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 200 },
        { duration: '150s', target: 200 }, // L4: atravessa a expiração
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
});

export function setup() {
  for (const url of ROTAS) {
    getChecado(url, 'warmup'); // gera o ISR de cada rota
  }
  sleep(61); // TODAS as rotas atravessam a janela de revalidate antes da carga
  return ROTAS;
}

export default function rodaOrigem(rotas) {
  const alvo = rotas[Math.floor(Math.random() * rotas.length)];
  getChecado(alvo, 'origem');
}

export const handleSummary = resumoJson('test-results/k6/cenario-origem.json');
