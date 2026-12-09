/**
 * Testes do rate limit em memória (M-2 do docs/13): janela fixa por
 * identificador para a API de resultados (caminho /api/) e para o conferidor
 * (/conferir e /<loteria>/conferir) — limite, janela, 429 com
 * `Retry-After`, bypass de informativas, IP só de proxy confiável
 * (`TRUST_PROXY=1`) e limpeza de entradas (sem vazamento). Nada é logado
 * (docs/04). Puro: relógio injetado.
 */

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_API_LIMIT,
  DEFAULT_CONFERIR_LIMIT,
  FixedWindowRateLimiter,
  WINDOW_MS,
  clientIdentifier,
  isRateLimitedRoute,
  limitFor,
  rateLimitedResponse,
  rateLimitConfigFromEnv,
  type RateLimitConfig,
} from '../rate-limit';

const T0 = Date.parse('2026-12-09T20:00:00Z');
const CONF: RateLimitConfig = { api: 60, conferir: 60, trustProxy: false };

describe('isRateLimitedRoute — só rotas caras; informativas NUNCA', () => {
  it('api e ferramentas são limitadas; informativo passa livre', () => {
    expect(isRateLimitedRoute('api')).toBe(true);
    expect(isRateLimitedRoute('ferramentas')).toBe(true);
    expect(isRateLimitedRoute('informativo')).toBe(false);
  });

  it('limite por classe (config separável: api 60, conferir 120)', () => {
    expect(limitFor('api', CONF)).toBe(60);
    expect(limitFor('ferramentas', { api: 60, conferir: 120, trustProxy: false })).toBe(120);
  });
});

describe('rateLimitConfigFromEnv — envs com default conservador', () => {
  it('padrão: 60/60 e TRUST_PROXY desligado (docs/21 §5 R1)', () => {
    expect(rateLimitConfigFromEnv({})).toEqual({
      api: DEFAULT_API_LIMIT,
      conferir: DEFAULT_CONFERIR_LIMIT,
      trustProxy: false,
    });
    expect(DEFAULT_API_LIMIT).toBe(60);
    expect(DEFAULT_CONFERIR_LIMIT).toBe(60);
  });

  it('envs válidas sobrepõem; inválidas caem no padrão (nunca ilimitado)', () => {
    expect(
      rateLimitConfigFromEnv({
        RATE_LIMIT_API_PER_MINUTE: '30',
        RATE_LIMIT_CONFERIR_PER_MINUTE: '120',
        TRUST_PROXY: '1',
      }),
    ).toEqual({ api: 30, conferir: 120, trustProxy: true });
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_API_PER_MINUTE: '0' })).toMatchObject({ api: 60 });
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_API_PER_MINUTE: '-5' })).toMatchObject({ api: 60 });
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_API_PER_MINUTE: 'abc' })).toMatchObject({ api: 60 });
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_CONFERIR_PER_MINUTE: '1.5' })).toMatchObject({
      conferir: 60,
    });
    expect(rateLimitConfigFromEnv({ TRUST_PROXY: 'true' })).toMatchObject({ trustProxy: false });
  });
});

describe('clientIdentifier — IP só de proxy confiável (TRUST_PROXY=1)', () => {
  const headers = (xff: string | null) => ({
    get: (name: string) => (name === 'x-forwarded-for' ? xff : null),
  });

  it('COM TRUST_PROXY: primeiro IP do x-forwarded-for (injetado pela borda)', () => {
    const trusted: RateLimitConfig = { ...CONF, trustProxy: true };
    expect(clientIdentifier(headers('203.0.113.7, 10.0.0.1'), trusted)).toBe('203.0.113.7');
  });

  it('SEM TRUST_PROXY: header de cliente é SPOOFABLE → balde anônimo compartilhado', () => {
    // mesmo com x-forwarded-for presente, sem TRUST_PROXY não se confia:
    expect(clientIdentifier(headers('203.0.113.7'), CONF)).toBe('anon');
  });

  it('TRUST_PROXY sem header útil → balde anônimo (nunca identificador vazio)', () => {
    const trusted: RateLimitConfig = { ...CONF, trustProxy: true };
    expect(clientIdentifier(headers(null), trusted)).toBe('anon');
    expect(clientIdentifier(headers('   '), trusted)).toBe('anon');
  });
});

describe('FixedWindowRateLimiter — limite, janela e 429', () => {
  it('permite até o limite e NEGA a partir dele (429 com Retry-After crescente)', () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i < 60; i++) {
      const v = limiter.check('cliente-a', 60, T0 + i);
      expect(v.allowed, `requisição ${i + 1}`).toBe(true);
    }
    const negada = limiter.check('cliente-a', 60, T0 + 60);
    expect(negada.allowed).toBe(false);
    expect(negada.remaining).toBe(0);
    expect(negada.retryAfterSeconds).toBeGreaterThan(0);
    expect(negada.retryAfterSeconds).toBeLessThanOrEqual(60);
    // Retry-After DECRESCe conforme a janela passa (cabe no header):
    const tarde = limiter.check('cliente-a', 60, T0 + WINDOW_MS - 5_000);
    expect(tarde.retryAfterSeconds).toBe(5);
  });

  it('a janela vira e o cliente volta a ter orçamento completo', () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i < 60; i++) limiter.check('c', 60, T0 + i);
    // primeira requisição da NOVA janela: orçamento cheio (60 − 1 consumido):
    const renovada = limiter.check('c', 60, T0 + WINDOW_MS);
    expect(renovada.allowed).toBe(true);
    expect(renovada.remaining).toBe(59);
    expect(limiter.check('c', 60, T0 + WINDOW_MS).remaining).toBe(58); // mesma janela
  });

  it('identificadores são independentes (um estourar não afeta outro)', () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i < 60; i++) limiter.check('a', 60, T0 + i);
    expect(limiter.check('a', 60, T0 + 60).allowed).toBe(false);
    expect(limiter.check('b', 60, T0 + 60).allowed).toBe(true);
  });

  it('limite configurável por classe (conferir 120 → não nega no 61º)', () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i < 120; i++) {
      expect(limiter.check('conf', 120, T0 + i).allowed, `req ${i + 1}`).toBe(true);
    }
    expect(limiter.check('conf', 120, T0 + 120).allowed).toBe(false);
  });

  it('LIMPEZA: mapa não cresce indefinidamente (varredura descarta expiradas)', () => {
    const limiter = new FixedWindowRateLimiter(500); // teto baixo para o teste
    // 800 identificadores distintos no MESMO instante: o teto REAL contém
    // (IDs além do teto dividem o balde de overflow):
    for (let i = 0; i < 800; i++) {
      limiter.check(`ip-${i}`, 60, T0);
    }
    expect(limiter.size).toBeLessThanOrEqual(500);
    // ...1 hora depois, UMA checagem dispara a varredura: as janelas
    // expiradas são descartadas (nada vaza para sempre):
    limiter.check('novo', 60, T0 + WINDOW_MS * 2);
    expect(limiter.size).toBeLessThanOrEqual(500);
    expect(limiter.size).toBeLessThan(800);
  });

  it('TETO REAL (fecho M-2): sob ataque com MUITOS IDs ATIVOS, size <= teto SEMPRE', () => {
    const limiter = new FixedWindowRateLimiter(500);
    // ataque: 5.000 IDs distintos, todos ATIVOS (mesmo instante), sem expirar:
    for (let i = 0; i < 5_000; i++) {
      limiter.check(`ataque-${i}`, 60, T0);
      expect(limiter.size).toBeLessThanOrEqual(500); // invariante a cada passo
    }
    expect(limiter.size).toBe(500); // exatamente no teto, nunca acima
  });

  it('TETO REAL: cliente já registrado continua contado; IDs novos dividem o overflow', () => {
    const limiter = new FixedWindowRateLimiter(100);
    // cliente legítimo registrado ANTES do ataque:
    expect(limiter.check('legitimo', 60, T0).remaining).toBe(59);
    // ataque com 300 IDs novos ativos (teto 100): nunca evicta o registrado
    for (let i = 0; i < 300; i++) {
      limiter.check(`ataque-${i}`, 60, T0);
    }
    expect(limiter.size).toBeLessThanOrEqual(100);
    // o cliente registrado NÃO foi evictado: continua com sua contagem
    // (59 consumidos + este → 58 restantes na MESMA janela):
    expect(limiter.check('legitimo', 60, T0).remaining).toBe(58);
    // IDs novos pós-ataque dividem o balde de overflow, que o ataque já
    // esgotou (60 req/min compartilhados) → NEGADOS (429):
    const negado = limiter.check('novo-1', 60, T0);
    expect(negado.allowed).toBe(false);
    expect(negado.retryAfterSeconds).toBeGreaterThan(0);
    // e o legítimo segue contado normalmente, intacto:
    expect(limiter.check('legitimo', 60, T0).allowed).toBe(true);
    expect(limiter.size).toBeLessThanOrEqual(100);
  });
});

describe('rateLimitedResponse (fecho M-2): 429 com os headers da classe', () => {
  it('classe api: CSP default-src none, no-store, Retry-After e corpo fixo', async () => {
    const res = rateLimitedResponse('api', 12);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('12');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe('rate-limited');
    expect(JSON.stringify(body)).not.toMatch(/ip|aposta|bet/i);
  });

  it('classe ferramentas: CSP com nonce de verdade (coerente), no-store e Retry-After', () => {
    const res = rateLimitedResponse('ferramentas', 1);
    expect(res.status).toBe(429);
    const csp = res.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain("'nonce-");
    expect(csp).toContain("'strict-dynamic'");
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Retry-After')).toBe('1');
  });

  it('Retry-After fracionário/zero é arredondado para ≥ 1', () => {
    expect(rateLimitedResponse('api', 0.4).headers.get('Retry-After')).toBe('1');
  });
});
