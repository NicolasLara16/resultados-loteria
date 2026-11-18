/**
 * Testes unitários das funções de validação da CLI de captura
 * (`scripts/lib/captura-plan.mjs`) — endurecimento do achado BAIXO do
 * auditor-seg no ciclo 3.1 (docs/13): a validação do plano antes conferia
 * só o `hostname`; agora exige `https:`, porta 443 (ou padrão), caminho na
 * allowlist por host e leitura de corpo em stream com abort no limite.
 */
import { describe, expect, it } from 'vitest';

import {
  ALLOWED_HOSTS,
  ALLOWED_PATH_PREFIXES,
  collectBodyWithLimit,
  DEFAULT_MAX_BYTES,
  validatePlanItem,
  validatePlanUrl,
} from '../../scripts/lib/captura-plan.mjs';

describe('validatePlanUrl — esquema, porta, host e CAMINHO (D11)', () => {
  it('aceita as URLs reais das fixtures (caixa, guidi, loteriascaixa)', () => {
    const urls = [
      'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotomania',
      'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotomania/2997',
      'https://servicebus3.caixa.gov.br/portaldeloterias/api/quina/1',
      'https://api.guidi.dev.br/loteria/lotomania/2997',
      'https://loteriascaixa-api.herokuapp.com/api/lotomania/2997',
      'https://loteriascaixa-api.herokuapp.com/api/lotofacil', // histórico (locate)
    ];
    for (const url of urls) {
      const check = validatePlanUrl(url);
      expect(check.ok, url).toBe(true);
      if (check.ok) {
        expect(check.url.hostname).toBe(new URL(url).hostname);
      }
    }
  });

  it('recusa http:, porta != 443 e porta explícita 80', () => {
    expect(
      validatePlanUrl('http://servicebus2.caixa.gov.br/portaldeloterias/api/megasena'),
    ).toEqual({
      ok: false,
      reason: expect.stringContaining('esquema proibido'),
    });
    expect(
      validatePlanUrl('https://servicebus2.caixa.gov.br:8443/portaldeloterias/api/megasena'),
    ).toEqual({ ok: false, reason: expect.stringContaining('porta proibida') });
    expect(
      validatePlanUrl('https://servicebus2.caixa.gov.br:80/portaldeloterias/api/megasena'),
    ).toEqual({
      ok: false,
      reason: expect.stringContaining('porta proibida'),
    });
  });

  it('recusa host fora da allowlist e host permitido com caminho de OUTRO host', () => {
    expect(validatePlanUrl('https://example.com/portaldeloterias/api/megasena')).toEqual({
      ok: false,
      reason: expect.stringContaining('host fora da allowlist'),
    });
    // hostname válido + caminho que não pertence a ele: recusado (achado BAIXO).
    expect(validatePlanUrl('https://api.guidi.dev.br/portaldeloterias/api/megasena')).toEqual({
      ok: false,
      reason: expect.stringContaining('caminho fora da allowlist'),
    });
    expect(validatePlanUrl('https://servicebus2.caixa.gov.br/outro/caminho/megasena')).toEqual({
      ok: false,
      reason: expect.stringContaining('caminho fora da allowlist'),
    });
    expect(validatePlanUrl('https://servicebus2.caixa.gov.br/')).toEqual({
      ok: false,
      reason: expect.stringContaining('caminho fora da allowlist'),
    });
  });

  it('recusa credenciais na URL e traversal no caminho', () => {
    expect(
      validatePlanUrl('https://user:pass@servicebus2.caixa.gov.br/portaldeloterias/api/megasena'),
    ).toEqual({ ok: false, reason: expect.stringContaining('credenciais') });
    // O parser de URL normaliza `/../`, mas o caminho resultante cai fora da
    // allowlist por prefixo (defesa em profundidade: normalização + prefixo).
    // O segmento '..' literal é recusado na validação de FILE (ver item abaixo),
    // que não passa por normalização de URL.
    expect(
      validatePlanUrl('https://servicebus2.caixa.gov.br/portaldeloterias/api/../admin'),
    ).toEqual({ ok: false, reason: expect.stringContaining('caminho') });
  });

  it('recusa URL ausente, não textual e ilegível', () => {
    expect(validatePlanUrl(undefined)).toEqual({
      ok: false,
      reason: expect.stringContaining('ausente'),
    });
    expect(validatePlanUrl(123)).toEqual({
      ok: false,
      reason: expect.stringContaining('não textual'),
    });
    expect(validatePlanUrl('https://servicebus2 caixa.gov.br')).toEqual({
      ok: false,
      reason: expect.stringContaining('ilegível'),
    });
  });

  it('allowlist fixa em código: os 4 hosts do docs/01 + o host F7 restrito por caminho', () => {
    expect([...ALLOWED_HOSTS].sort()).toEqual([
      'api.guidi.dev.br',
      'loteriascaixa-api.herokuapp.com',
      'servicebus2.caixa.gov.br',
      'servicebus3.caixa.gov.br',
      'www.caixa.gov.br', // F7: lista oficial dos times do coração (usuário, 2026-11-18)
    ]);
    for (const host of ALLOWED_HOSTS) {
      expect(ALLOWED_PATH_PREFIXES[host]?.length ?? 0).toBeGreaterThan(0);
    }
    // F7: caminho RESTRITO — só a página de downloads da Timemania (exata)
    // e o prefixo de arquivos dela; nada mais do host é aceito:
    expect(ALLOWED_PATH_PREFIXES['www.caixa.gov.br']).toEqual([
      '/site/Paginas/downloads.aspx',
      '/Downloads/loterias-timemania/',
    ]);
  });
});

describe('validatePlanItem — file seguro, maxBytes e locate', () => {
  const url = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/lotomania/2997';

  it('aceita um item válido (com e sem opcionais)', () => {
    expect(validatePlanItem({ file: 'tests/fixtures/lotomania/2997.caixa.json', url })).toEqual({
      ok: true,
    });
    expect(
      validatePlanItem({ file: 'tests/fixtures/x.json', url, maxBytes: 2_000_000, locate: true }),
    ).toEqual({ ok: true });
  });

  it('recusa file ausente, sem .json, absoluto e com traversal', () => {
    expect(validatePlanItem({ url })).toEqual({
      ok: false,
      reason: expect.stringContaining('file'),
    });
    expect(validatePlanItem({ file: 'fixtures/x.txt', url })).toEqual({
      ok: false,
      reason: expect.stringContaining('.json'),
    });
    expect(validatePlanItem({ file: 'C:/tests/fixtures/x.json', url })).toEqual({
      ok: false,
      reason: expect.stringContaining('absoluto'),
    });
    expect(validatePlanItem({ file: '/etc/passwd.json', url })).toEqual({
      ok: false,
      reason: expect.stringContaining('absoluto'),
    });
    expect(validatePlanItem({ file: 'tests/../../secrets.json', url })).toEqual({
      ok: false,
      reason: expect.stringContaining('traversal'),
    });
  });

  it('recusa url inválida, maxBytes não inteiro/não positivo e locate não booleano', () => {
    expect(validatePlanItem({ file: 'a.json', url: 'http://example.com/x' })).toEqual({
      ok: false,
      reason: expect.stringContaining('url inválida'),
    });
    for (const maxBytes of [0, -1, 1.5, '1MB', null]) {
      expect(validatePlanItem({ file: 'a.json', url, maxBytes })).toEqual({
        ok: false,
        reason: expect.stringContaining('maxBytes inválido'),
      });
    }
    expect(validatePlanItem({ file: 'a.json', url, locate: 'sim' })).toEqual({
      ok: false,
      reason: expect.stringContaining('locate inválido'),
    });
  });

  it('recusa item não-objeto e DEFAULT_MAX_BYTES é 1 MB', () => {
    expect(validatePlanItem(null)).toEqual({
      ok: false,
      reason: expect.stringContaining('objeto'),
    });
    expect(validatePlanItem(['a.json'])).toEqual({
      ok: false,
      reason: expect.stringContaining('objeto'),
    });
    expect(DEFAULT_MAX_BYTES).toBe(1_000_000);
  });
});

/** Fábrica de corpo async-iterável fake (mesma forma do `response.body` web). */
function fakeBody(chunks: Uint8Array[], onErrorAt?: number) {
  let index = 0;
  let cancelled = 0;
  return {
    pulls: () => index,
    cancels: () => cancelled,
    async *[Symbol.asyncIterator]() {
      while (index < chunks.length) {
        const chunk = chunks[index]!;
        index += 1;
        if (onErrorAt !== undefined && index > onErrorAt) {
          throw new Error('stream quebrado');
        }
        yield chunk;
      }
    },
    async cancel() {
      cancelled += 1;
    },
  };
}

describe('collectBodyWithLimit — leitura em stream com abort no limite', () => {
  it('lê o corpo inteiro abaixo do limite e devolve o texto', async () => {
    const body = fakeBody([new TextEncoder().encode('{"a":'), new TextEncoder().encode('1}')]);
    const read = await collectBodyWithLimit(body, DEFAULT_MAX_BYTES);
    expect(read.tooBig).toBe(false);
    expect(read.error).toBeUndefined();
    expect(read.body).toBe('{"a":1}');
    expect(read.bytes).toBe(7);
    expect(body.pulls()).toBe(2);
  });

  it('ABORTA no limite: devolve tooBig, cancela o stream e para de consumir', async () => {
    const chunk = new Uint8Array(600).fill(65); // 600 bytes de "A"
    const body = fakeBody([chunk, chunk, chunk]);
    const read = await collectBodyWithLimit(body, 1_000); // 1.201 bytes > 1.000
    expect(read.tooBig).toBe(true);
    expect(read.body).toBe('');
    expect(read.bytes).toBe(1_200);
    expect(body.pulls()).toBe(2); // parou no chunk que estourou o limite
    expect(body.cancels()).toBe(1);
  });

  it('exatamente no limite não é tooBig', async () => {
    const chunk = new Uint8Array(10).fill(66);
    const read = await collectBodyWithLimit(fakeBody([chunk, chunk]), 20);
    expect(read.tooBig).toBe(false);
    expect(read.body).toBe('BB'.padEnd(20, 'B'));
  });

  it('corpo nulo e maxBytes inválido devolvem caminhos seguros', async () => {
    expect(await collectBodyWithLimit(null, 100)).toEqual({ tooBig: false, bytes: 0, body: '' });
    const read = await collectBodyWithLimit(fakeBody([new Uint8Array(4)]), 0);
    expect(read.error).toBeDefined();
    expect(read.body).toBe('');
  });

  it('erro no meio do stream é reportado sem lançar', async () => {
    const chunk = new Uint8Array(5).fill(67);
    const read = await collectBodyWithLimit(fakeBody([chunk, chunk], 1), 1_000);
    expect(read.tooBig).toBe(false);
    expect(read.error).toContain('stream quebrado');
    expect(read.bytes).toBe(5);
  });
});
