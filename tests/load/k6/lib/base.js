/**
 * Base comum dos cenários k6 (Fase 05, item E7a; docs/20, docs/28).
 *
 * JS puro executado PELO BINÁRIO k6 (ou `docker run grafana/k6`) — NENHUMA
 * dependência npm no projeto (docs/18 §2.7 aprova k6 como alternativa ao
 * autocannon; o manager aprovou na Fase 05).
 *
 * Regras duras:
 * - Alvo SOMENTE via `BASE_URL` (obrigatória) — nunca contra terceiros;
 *   host com `caixa.gov.br`/`loterias.caixa` é RECUSADO na inicialização.
 * - Sem burlar proteção: o conferidor é testado num ambiente de teste com
 *   o teto de rate limit alto (`RATE_LIMIT_*_PER_MINUTE`, padrão do runner
 *   de teste do projeto); o script NUNCA forja identidade/token.
 */

import http from 'k6/http';
import { check } from 'k6';

export const HOSTS_PROIBIDOS = ['caixa.gov.br', 'loterias.caixa'];

/** Valida e normaliza `BASE_URL` (obrigatória; recusa a CAIXA). */
export function baseUrlObrigatoria(env) {
  const bruta = (env.BASE_URL ?? '').trim();
  if (bruta === '') {
    throw new Error(
      'BASE_URL é OBRIGATÓRIA (ex.: BASE_URL=http://127.0.0.1:3000). ' +
        'A carga nunca é dirigida a um host fora do alvo declarado.',
    );
  }
  let url;
  try {
    url = new URL(bruta);
  } catch {
    throw new Error(`BASE_URL inválida (${bruta}): use uma origem http(s) sem caminho.`);
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new Error('BASE_URL deve ser só a origem (sem caminho, query ou fragmento).');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('BASE_URL deve usar http(s).');
  }
  const host = url.hostname.toLowerCase();
  for (const proibido of HOSTS_PROIBIDOS) {
    if (host.includes(proibido)) {
      throw new Error(
        `BASE_URL proibida: carga contra ${proibido} é vedada (nunca contra a CAIXA).`,
      );
    }
  }
  return bruta.replace(/\/+$/, '');
}

/**
 * Thresholds comuns: p95 no aceito (docs/18 §2.7) e taxa de erro, ambos com
 * STOP automático (abortOnFail). Parada por CPU/RAM observada é MANUAL
 * (`docker stats --no-stream`; procedimento em docs/28 §5).
 */
export function thresholdsDe(p95Ms, taxaErroMax) {
  return {
    http_req_duration: [{ threshold: `p(95)<${p95Ms}`, abortOnFail: true }],
    http_req_failed: [{ threshold: `rate<${taxaErroMax}`, abortOnFail: true }],
  };
}

/** Opções-base compartilhadas (estatísticas de resumo com p50/p95/p99). */
export function opcoesBase(extra) {
  return {
    summaryTrendStats: ['avg', 'min', 'med', 'p(50)', 'p(90)', 'p(95)', 'p(99)', 'max'],
    ...extra,
  };
}

/**
 * Saída resumida em JSON (arquivo montado como volume no `docker run`;
 * em binário local, caminho relativo ao cwd do k6). Sobrescreva com
 * `K6_SAIDA=/caminho/resultado.json`.
 */
export function resumoJson(caminhoPadrao) {
  return function (data) {
    const destino = __ENV.K6_SAIDA || caminhoPadrao;
    return { [destino]: JSON.stringify(data, null, 2) };
  };
}

/** GET com verificação de status e etiqueta (tag) para thresholds por grupo. */
export function getChecado(url, tag) {
  const resposta = http.get(url, { tags: { perfil: tag } });
  check(resposta, {
    'status 2xx/3xx': (r) => r.status >= 200 && r.status < 400,
  });
  return resposta;
}

/** Tag `nome=valor` usada nos thresholds por grupo. */
export function tagDe(nome, valor) {
  return { perfil: `${nome}:${valor}` };
}
