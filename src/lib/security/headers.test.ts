import { describe, expect, it } from 'vitest';

import {
  API_CSP,
  classifyRoute,
  createNonce,
  ferramentasCsp,
  informativoCsp,
  securityHeaders,
} from './headers';

describe('classifyRoute (D21)', () => {
  it.each([
    ['/conferir', 'ferramentas'],
    ['/conferir/', 'ferramentas'],
    ['/mega-sena/conferir', 'ferramentas'],
    ['/mega-sena/conferir/', 'ferramentas'],
    ['/api/health', 'api'],
    ['/api', 'api'],
    ['/', 'informativo'],
    ['/mega-sena', 'informativo'],
    ['/mega-sena/concurso/3084', 'informativo'],
    ['/mega-sena/historico/pagina/2', 'informativo'],
    // 4C/E (docs/19 §2.2 nota D21): `/[slug]/como-conferir` NÃO casa com
    // FERRAMENTAS_RE — permanece informativo (editórial, indexável).
    ['/mega-sena/como-conferir', 'informativo'],
    ['/lotomania/como-conferir', 'informativo'],
    ['/mega-sena/como-jogar', 'informativo'],
    ['/quina/perguntas-frequentes', 'informativo'],
    ['/sobre', 'informativo'],
    ['/conferir-algo', 'informativo'],
    ['/a/b/conferir', 'informativo'],
  ] as const)('%s → %s', (path, expected) => {
    expect(classifyRoute(path)).toBe(expected);
  });

  it.each([
    // Fecho M-2 (reauditoria): variantes de caixa/encoding/barras NÃO escapam
    // da classe cara por normalização conservadora:
    ['/Conferir', 'ferramentas'],
    ['/MEGA-SENA/Conferir', 'ferramentas'],
    ['/API/health', 'api'],
    ['/API', 'api'],
    ['//conferir', 'ferramentas'],
    ['/conferir//', 'ferramentas'],
    ['/mega-sena//conferir/', 'ferramentas'],
    ['/%63onferir', 'ferramentas'], // %63 = 'c'
    ['/%63%6Fnferir', 'ferramentas'], // %63%6F = 'co' → conferir
    ['/%2Fconferir', 'ferramentas'], // %2F = '/' → '//conferir' → colapsa
    ['/%2e%2e/conferir', 'ferramentas'], // traversal → MAIS restritivo
    ['/mega-sena/%2e/conferir', 'ferramentas'],
    ['/%2e%2e/api/health', 'ferramentas'], // traversal → MAIS restritivo (não 'api')
    ['/%0Aconferir', 'informativo'], // %0A = '\n' → segmento inválido p/ regex
  ] as const)('normalizada: %s → %s', (path, expected) => {
    expect(classifyRoute(path)).toBe(expected);
  });

  it.each([
    // informativas legítimas NÃO viram ferramentas por engano:
    ['/mega-sena/como-conferir', 'informativo'],
    ['/CONFERIR-RESULTADOS', 'informativo'],
    ['/conferir-resultados', 'informativo'],
    ['/mega-sena/Como-Conferir', 'informativo'],
    ['/sobre', 'informativo'],
  ] as const)('informativas preservadas: %s → %s', (path, expected) => {
    expect(classifyRoute(path)).toBe(expected);
  });
});

describe('CSP de ferramentas (enforced, nonce)', () => {
  const csp = ferramentasCsp('abc123', false);

  it('exige nonce e strict-dynamic, sem unsafe-inline/unsafe-eval em produção', () => {
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('bloqueia rede externa, formulários, base, objetos e frames', () => {
    for (const d of [
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'",
      "frame-ancestors 'none'",
    ]) {
      expect(csp).toContain(d);
    }
  });

  it('não tem nenhum host de terceiro nem reporte externo', () => {
    expect(csp).not.toMatch(/https?:\/\//);
    expect(csp).not.toMatch(/report-(uri|to)/);
    expect(csp).not.toContain("'report-sample'");
  });

  it('em dev permite apenas unsafe-eval adicional', () => {
    expect(ferramentasCsp('n', true)).toContain("'unsafe-eval'");
  });
});

describe('securityHeaders', () => {
  it('ferramentas: no-store, no-referrer e nonce obrigatório', () => {
    const h = securityHeaders('ferramentas', { nonce: 'n1', isDev: false });
    expect(h['Cache-Control']).toBe('no-store');
    expect(h['Referrer-Policy']).toBe('no-referrer');
    expect(h['Content-Security-Policy']).toContain("'nonce-n1'");
    expect(() => securityHeaders('ferramentas', { isDev: false })).toThrow();
  });

  it('informativo: CSP base sem hosts de terceiros (AdSense só em Report-Only no C5)', () => {
    const h = securityHeaders('informativo', { isDev: false });
    expect(h['Content-Security-Policy']).toBe(informativoCsp(false));
    expect(h['Content-Security-Policy']).not.toMatch(/https?:\/\//);
    expect(h['Content-Security-Policy']).toContain("frame-ancestors 'none'");
  });

  it('api: default-src none', () => {
    expect(securityHeaders('api', { isDev: false })['Content-Security-Policy']).toBe(API_CSP);
  });

  it('todas as classes enviam nosniff e Permissions-Policy', () => {
    for (const c of ['informativo', 'api'] as const) {
      const h = securityHeaders(c, { isDev: false });
      expect(h['X-Content-Type-Options']).toBe('nosniff');
      expect(h['Permissions-Policy']).toContain('camera=()');
    }
  });

  it('PRODUÇÃO (SITE_ENV ausente/production): NENHUM X-Robots-Tag (E2, docs/21 §10)', () => {
    for (const env of [{}, { SITE_ENV: 'production' }]) {
      for (const c of ['informativo', 'ferramentas', 'api'] as const) {
        const h = securityHeaders(c, {
          isDev: false,
          env,
          ...(c === 'ferramentas' ? { nonce: 'n1' } : {}),
        });
        expect(h['X-Robots-Tag']).toBeUndefined();
      }
    }
  });

  it('HOMOLOGAÇÃO (SITE_ENV=staging): X-Robots-Tag noindex, nofollow, noarchive nas 3 classes', () => {
    const env = { SITE_ENV: 'staging' };
    for (const c of ['informativo', 'ferramentas', 'api'] as const) {
      const h = securityHeaders(c, {
        isDev: false,
        env,
        ...(c === 'ferramentas' ? { nonce: 'n1' } : {}),
      });
      expect(h['X-Robots-Tag']).toBe('noindex, nofollow, noarchive');
    }
  });
});

describe('createNonce', () => {
  it('gera valores únicos e em base64', () => {
    const values = new Set(Array.from({ length: 200 }, () => createNonce()));
    expect(values.size).toBe(200);
    for (const v of values) expect(v).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });
});
