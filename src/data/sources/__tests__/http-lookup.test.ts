/**
 * Testes do lookup seguro da ingestão (MEDIO-1 do docs/13 + correção do
 * contrato de retorno, 17/11/2026): o Node 22 (autoSelectFamily/Happy
 * Eyeballs) chama o lookup custom do cliente com `options.all = true` e
 * EXIGE resposta em ARRAY `callback(null, LookupAddress[])`; com `all`
 * ausente/false, endereço único. A forma errada fazia `net/tls` receber IP
 * `undefined` e abortar ANTES de abrir conexão (ERR_INVALID_IP_ADDRESS) —
 * a ingestão real nunca conectou contra DNS nominal (só 127.0.0.1 literal,
 * que pula DNS, passava nos testes antigos).
 *
 * A validação fail-closed é idêntica nas duas formas: TODOS os endereços são
 * inspecionados; UM endereço proibido rejeita a resolução inteira (nada é
 * filtrado silenciosamente). Nenhuma rede externa: o `node:dns` é simulado;
 * o teste integrado usa servidor HTTP local em `localhost` (nome, não
 * literal de IP — só assim o cliente chama o lookup injetado).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchSourceJson, safeLookup } from '../http';
import type { LookupAddress } from 'node:dns';

/** dnsLookup simulado, controlado por teste (o `safeLookup` usa `node:dns`). */
const dnsState = vi.hoisted(() => ({
  impl: null as
    | ((
        host: string,
        options: unknown,
        callback: (err: Error | null, addresses?: { address: string; family: number }[]) => void,
      ) => void)
    | null,
}));

vi.mock('node:dns', () => ({
  lookup: (
    host: string,
    options: unknown,
    callback: (err: Error | null, addresses?: { address: string; family: number }[]) => void,
  ): void => {
    dnsState.impl?.(host, options, callback);
  },
}));

type LookupCallback = (
  err: Error | null,
  address?: string | LookupAddress | LookupAddress[],
  family?: number,
) => void;

function runSafeLookup(
  host: string,
  all: boolean | undefined,
): Promise<{
  err: Error | null;
  address: string | LookupAddress | LookupAddress[] | undefined;
  family?: number;
}> {
  return new Promise((resolve) => {
    const lookup = safeLookup();
    (lookup as unknown as (h: string, o: { all?: boolean }, cb: LookupCallback) => void)(
      host,
      { all },
      (err, address, family) => {
        resolve({ err, address, family });
      },
    );
  });
}

describe('safeLookup — contrato de retorno conforme o pedido do Node (MEDIO-1)', () => {
  beforeAll(() => {
    dnsState.impl = (host, options) => {
      throw new Error(
        `DNS simulado não configurado (host=${String(host)}, options=${JSON.stringify(options)})`,
      );
    };
  });

  it('all:true → devolve ARRAY com TODOS os endereços válidos (sem filtrar)', async () => {
    dnsState.impl = (host, options, callback) => {
      expect(host).toBe('servicebus2.caixa.gov.br');
      expect((options as { all?: boolean }).all).toBe(true);
      callback(null, [
        { address: '200.201.160.5', family: 4 },
        { address: '2606:4700::1111', family: 6 },
      ]);
    };
    const out = await runSafeLookup('servicebus2.caixa.gov.br', true);
    expect(out.err).toBeNull();
    expect(out.address).toEqual([
      { address: '200.201.160.5', family: 4 },
      { address: '2606:4700::1111', family: 6 },
    ]);
  });

  it('all:true com UM endereço proibido no meio → rejeita a resolução INTEIRA (fail-closed)', async () => {
    for (const proibido of [
      '10.0.0.5',
      '169.254.169.254',
      '127.0.0.1',
      '::1',
      '::ffff:127.0.0.1',
    ]) {
      dnsState.impl = (_host, _options, callback) => {
        callback(null, [
          { address: '200.201.160.5', family: 4 },
          { address: proibido, family: 4 },
        ]);
      };
      const out = await runSafeLookup('host-proibido.test', true);
      expect(out.err, `esperado erro para ${proibido}`).not.toBeNull();
      expect((out.err as Error).message).toContain(proibido);
    }
  });

  it('all ausente/false → forma de ENDEREÇO ÚNICO (primeiro endereço, family)', async () => {
    dnsState.impl = (_host, options, callback) => {
      expect((options as { all?: boolean }).all).toBe(true); // a consulta interna é sempre all
      callback(null, [
        { address: '200.201.160.5', family: 4 },
        { address: '2606:4700::1111', family: 6 },
      ]);
    };
    const semAll = await runSafeLookup('host.test', undefined);
    expect(semAll.err).toBeNull();
    expect(semAll.address).toBe('200.201.160.5');
    expect(semAll.family).toBe(4);
    const comAllFalse = await runSafeLookup('host.test', false);
    expect(comAllFalse.err).toBeNull();
    expect(comAllFalse.address).toBe('200.201.160.5');
    expect(comAllFalse.family).toBe(4);
  });

  it('all:false com endereço proibido → rejeita (mesma validação da forma única)', async () => {
    dnsState.impl = (_host, _options, callback) => {
      callback(null, [{ address: '192.168.1.1', family: 4 }]);
    };
    const out = await runSafeLookup('host-proibido.test', false);
    expect(out.err).not.toBeNull();
    expect((out.err as Error).message).toContain('192.168.1.1');
  });

  it('lista vazia e erro de DNS rejeitam (fail-closed)', async () => {
    dnsState.impl = (_host, _options, callback) => {
      callback(null, []);
    };
    const vazia = await runSafeLookup('host.test', true);
    expect(vazia.err).not.toBeNull();
    expect((vazia.err as Error).message).toContain('DNS sem endereço');

    dnsState.impl = (_host, _options, callback) => {
      callback(new Error('ENOTFOUND simulado'));
    };
    const comErro = await runSafeLookup('host.test', true);
    expect(comErro.err).not.toBeNull();
    expect((comErro.err as Error).message).toContain('ENOTFOUND simulado');
  });
});

describe('fetchSourceJson integrado: caminho do lookup com all:true (Happy Eyeballs) sobre localhost', () => {
  // `localhost` é um NOME (não literal de IP): só assim o cliente http chama o
  // lookup — reproduzindo o caminho que quebrou contra DNS real. Sem rede
  // externa: o servidor escuta em 127.0.0.1 e o lookup injetado resolve
  // localhost → 127.0.0.1 na forma ARRAY (como o safeLookup corrigido).
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('lookup com all:true em forma ARRAY conecta e recebe o corpo (regressão ERR_INVALID_IP_ADDRESS)', async () => {
    server.once('request', (_req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"happy":"eyeballs"}');
    });
    const lookup = (
      _host: string,
      options: { all?: boolean },
      callback: (
        err: Error | null,
        addresses?: { address: string; family: number }[] | string,
        family?: number,
      ) => void,
    ): void => {
      // Forma ARRAY quando o cliente pede all:true (o padrão do Node 22):
      if (options?.all === true) {
        callback(null, [{ address: '127.0.0.1', family: 4 }]);
        return;
      }
      callback(null, '127.0.0.1', 4);
    };
    const result = await fetchSourceJson(`http://localhost:${port}/api/x`, {
      allowedHostnames: new Set(['localhost']),
      lookup: lookup as never,
      timeoutMs: 3000,
      allowLocalHttp: true,
    });
    expect(result.status).toBe(200);
    expect(result.body).toBe('{"happy":"eyeballs"}');
  });

  it('lookup com all:true em forma de ENDEREÇO ÚNICO falha (documenta o contrato errado)', async () => {
    const lookup = (
      _host: string,
      options: { all?: boolean },
      callback: (err: Error | null, address?: string, family?: number) => void,
    ): void => {
      callback(null, '127.0.0.1', 4); // forma única mesmo com all:true (bug antigo)
    };
    await expect(
      fetchSourceJson(`http://localhost:${port}/api/x`, {
        allowedHostnames: new Set(['localhost']),
        lookup: lookup as never,
        timeoutMs: 3000,
        allowLocalHttp: true,
      }),
    ).rejects.toMatchObject({ code: 'network' });
  });
});
