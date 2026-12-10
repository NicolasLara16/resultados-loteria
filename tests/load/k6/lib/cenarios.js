/**
 * Perfis de carga compartilhados (Fase 05, item E7a; docs/18 §2.7, docs/28).
 *
 * Degraus de VUs: 50 → 100 → 250 → 500 (60 s cada, docs/18 §2.7 L1). O de
 * 1.000 VUs SÓ existe atrás de flag explícita (`K6_PERMITIR_1000=1`) — carga
 * dessa magnitude precisa de janela aprovada e observação de CPU/RAM.
 *
 * Perfis de chegada (rps) usam `ramping-arrival-rate` — o gerador não
 * precisa de uma VU por request em riscos altos (pico pós-sorteio, Mega da
 * Virada ≈ 830 rps = 50 mil req/min, docs/18 §2.7 L2).
 */

const DEGRAUS = [50, 100, 250, 500];

/** `K6_CENARIO` seleciona o teto de VUs; default 500 (perfil completo L1). */
export function perfilDeVus(env) {
  const escolhido = (env.K6_CENARIO ?? '500').trim();
  if (escolhido === '1000' && env.K6_PERMITIR_1000 !== '1') {
    throw new Error(
      'Carga de 1000 VUs exige flag explícita: K6_PERMITIR_1000=1 ' +
        '(janela aprovada + observação de CPU/RAM; docs/28 §5).',
    );
  }
  const teto = Number(escolhido);
  if (!DEGRAUS.includes(teto) && teto !== 1000) {
    throw new Error(`K6_CENARIO inválido (${escolhido}): use 50 | 100 | 250 | 500 | 1000.`);
  }
  const etapas = [];
  for (const degrau of [...DEGRAUS, ...(teto === 1000 ? [1000] : [])]) {
    if (degrau > teto) break;
    etapas.push({ duration: '60s', target: degrau }); // rampa de 60 s até o degrau
  }
  etapas.push({ duration: '60s', target: teto }); // sustentação no teto
  return { executor: 'ramping-vus', startVUs: 0, stages: etapas, gracefulRampDown: '10s' };
}

/**
 * Perfil de chegada (rps): rampa curta + sustentação. Ex.:
 * perfilDeRps(env, 830, 30, 120) → 0→830 rps em 30 s + 120 s sustentado.
 * O teto de 1000 rps também exige a flag `K6_PERMITIR_1000=1`.
 */
export function perfilDeRps(env, alvoRps, rampaSeg, sustentacaoSeg, preAlocadas, maxVus) {
  if (alvoRps > 830 && env.K6_PERMITIR_1000 !== '1') {
    throw new Error(
      `Alvo de ${alvoRps} rps excede o pico pós-sorteio documentado (830 rps ≈ 50 mil ` +
        'req/min, docs/18 §2.7). Para 1000 rps (L2/L5) use K6_PERMITIR_1000=1.',
    );
  }
  return {
    executor: 'ramping-arrival-rate',
    startRate: 0,
    timeUnit: '1s',
    preAllocatedVUs: preAlocadas,
    maxVUs: maxVus,
    stages: [
      { duration: `${rampaSeg}s`, target: alvoRps },
      { duration: `${sustentacaoSeg}s`, target: alvoRps },
    ],
  };
}

/** URLs de teste derivadas do snapshot (evite hardcode; passe por env). */
export function urlsDeModalidade(env) {
  const loteria = (env.K6_LOTERIA ?? 'mega-sena').trim();
  const recente = (env.K6_CONCURSO_RECENTE ?? '').trim();
  const antigo = (env.K6_CONCURSO_ANTIGO ?? '').trim();
  if (recente === '' || antigo === '') {
    throw new Error(
      'Informe K6_LOTERIA, K6_CONCURSO_RECENTE e K6_CONCURSO_ANTIGO ' +
        '(ex.: mega-sena, 3084, 3080 — snapshot do .data-e2e/.data).',
    );
  }
  return { loteria, recente, antigo };
}
