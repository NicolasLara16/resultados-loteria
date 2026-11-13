/**
 * Testes do cliente HTTP da ingestão (docs/09 §4.3; M1 do docs/08).
 * APENAS servidor HTTP local (127.0.0.1) — nenhuma rede externa no CI.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { LookupAddress } from 'node:dns';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fetchSourceJson, isForbiddenAddress } from '../http';

let server: Server;
let baseUrl: string;
let localLookup: unknown;

beforeEach(async () => {
  server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
  const lookup = (
    host: string,
    _options: unknown,
    callback: (err: Error | null, address?: string | LookupAddress, family?: number) => void,
  ): void => {
    callback(null, '127.0.0.1', 4);
  };
  localLookup = lookup as unknown;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('isForbiddenAddress (M1/MEDIO-1: CIDR + normalização)', () => {
  it('recusa privados, loopback, link-local, CGNAT, documentação e multicast', () => {
    for (const ip of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '100.64.0.1',
      '169.254.169.254',
      '0.0.0.0',
      '192.0.0.1',
      '192.0.2.1',
      '198.18.0.1',
      '198.51.100.7',
      '203.0.113.9',
      '224.0.0.1',
      '240.0.0.1',
      '255.255.255.255',
    ]) {
      expect(isForbiddenAddress(ip), `IPv4 ${ip}`).toBe(true);
    }
  });

  it('vetores IPv6 do parecer (docs/13, MEDIO-1)', () => {
    for (const ip of [
      '::ffff:a00:1', // IPv4-mapeado hex (10.0.0.1)
      '::ffff:7f00:1', // IPv4-mapeado hex (127.0.0.1)
      '0:0:0:0:0:ffff:c0a8:0101', // IPv4-mapeado (192.168.1.1)
      '[::1]', // colchetes
      'fe80::1%eth0', // zona
      'fd00::1', // fc00::/7
      '2001:db8::1', // documentação
      '64:ff9b::a00:1', // NAT64
      '2002:c000:201::', // 6to4 (192.0.2.1 embutido)
      '100::1', // discard-only
      '::', // não especificado
      'example.com', // não é IP
    ]) {
      expect(isForbiddenAddress(ip), `IPv6 ${ip}`).toBe(true);
    }
  });

  it('aceita 1 IP público válido (IPv4 e IPv6 globais)', () => {
    expect(isForbiddenAddress('200.201.160.5')).toBe(false);
    expect(isForbiddenAddress('2606:4700::1111')).toBe(false);
    expect(isForbiddenAddress('::ffff:c8c9:a005')).toBe(false); // 200.201.160.5 mapeado
  });
});

describe('fetchSourceJson sobre servidor local', () => {
  it('URL fora da allowlist rejeita (bad-url), mesmo com allowLocalHttp', async () => {
    await expect(fetchSourceJson(`${baseUrl}/x`, { allowLocalHttp: true })).rejects.toMatchObject({
      code: 'bad-url',
    });
  });

  it('sem allowLocalHttp, http local rejeita (só HTTPS em produção)', async () => {
    await expect(
      fetchSourceJson(`${baseUrl}/x`, {
        allowedHostnames: new Set(['127.0.0.1']),
        lookup: localLookup as never,
        allowLocalHttp: false,
      }),
    ).rejects.toMatchObject({ code: 'bad-url' });
  });

  it('com allowlist/lookup injetados (teste): 200 + sha256 do corpo', async () => {
    server.once('request', (req: IncomingMessage, res: ServerResponse) => {
      expect(req.headers['user-agent']).toBe('portal-loterias-ingest/1');
      expect(req.headers.accept).toBe('application/json');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
    const result = await fetchSourceJson(`${baseUrl}/api/megasena/1`, {
      allowedHostnames: new Set(['127.0.0.1']),
      lookup: localLookup as never,
      timeoutMs: 2000,
      allowLocalHttp: true,
    });
    expect(result.status).toBe(200);
    expect(result.body).toBe('{"ok":true}');
    expect(result.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('redirect (3xx) é recusado', async () => {
    server.once('request', (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(302, { Location: 'https://example.com/x' });
      res.end();
    });
    await expect(
      fetchSourceJson(`${baseUrl}/api/x`, {
        allowedHostnames: new Set(['127.0.0.1']),
        lookup: localLookup as never,
        timeoutMs: 2000,
        allowLocalHttp: true,
      }),
    ).rejects.toMatchObject({ code: 'redirect' });
  });

  it('corpo acima do limite aborta (too-large)', async () => {
    server.once('request', (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200);
      res.end('x'.repeat(5000));
    });
    await expect(
      fetchSourceJson(`${baseUrl}/api/x`, {
        allowedHostnames: new Set(['127.0.0.1']),
        lookup: localLookup as never,
        timeoutMs: 2000,
        maxBytes: 1000,
        allowLocalHttp: true,
      }),
    ).rejects.toMatchObject({ code: 'too-large' });
  });

  it('timeout aborta', async () => {
    server.once('request', (_req: IncomingMessage, res: ServerResponse) => {
      res.socket?.resume(); // nunca responde
    });
    await expect(
      fetchSourceJson(`${baseUrl}/api/x`, {
        allowedHostnames: new Set(['127.0.0.1']),
        lookup: localLookup as never,
        timeoutMs: 150,
        allowLocalHttp: true,
      }),
    ).rejects.toMatchObject({ code: 'timeout' });
  });

  it('HTTP 500 do servidor é transportado (a CLI decide o que fazer)', async () => {
    server.once('request', (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(500);
      res.end('{"erro":true}');
    });
    const result = await fetchSourceJson(`${baseUrl}/api/x`, {
      allowedHostnames: new Set(['127.0.0.1']),
      lookup: localLookup as never,
      timeoutMs: 2000,
      allowLocalHttp: true,
    });
    expect(result.status).toBe(500);
    expect(result.body).toBe('{"erro":true}');
  });
});
