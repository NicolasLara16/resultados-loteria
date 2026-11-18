/**
 * Cliente HTTP da ingestão (docs/09 §4.3; D11/M1 do docs/08). SÓ a CLI usa.
 *
 * Segurança (M1/B5):
 * - hostname validado contra a allowlist fixa em código (hosts.ts) — nunca de
 *   env/query/input;
 * - DNS resolvido ANTES da conexão e CADA endereço é inspecionado: recusa
 *   IP privado, loopback, link-local (incl. metadata 169.254.169.254), CGNAT
 *   e IPv4-mapeado-em-IPv6 (anti-TOCTOU);
 * - só HTTPS, só porta 443, NÃO segue redirect (3xx é erro);
 * - timeout de 10 s e corpo limitado a 1 MB (XLSX fora da Fase 02, D30);
 * - `Accept: application/json` e `User-Agent: portal-loterias-ingest/1`;
 *   nenhum header customizado (docs/01: o preflight da CAIXA falha).
 *
 * Testes injetam `lookup`/`allowedHostnames` por OPCÃO programática (nunca
 * por env) para usar um servidor HTTP local sem rede externa.
 */

import { createHash } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { LookupAddress } from 'node:dns';

import { ALLOWED_HOSTNAMES, checkTimemaniaF7Url, TIMEMANIA_F7 } from './hosts';

export class FetchError extends Error {
  readonly code:
    | 'bad-url'
    | 'forbidden-address'
    | 'redirect'
    | 'timeout'
    | 'too-large'
    | 'network'
    | 'http-status';
  constructor(code: (typeof FetchError.prototype)['code'], message: string) {
    super(message);
    this.name = 'FetchError';
    this.code = code;
  }
}

export interface FetchResult {
  status: number;
  body: string;
  /** sha256 hex do corpo bruto (rastreabilidade, D27/§0). */
  sha256: string;
}

export interface FetchOptions {
  /** Allowlist de hostnames (default: hosts.ts). Testes injetam outro. */
  allowedHostnames?: ReadonlySet<string>;
  /** Função de DNS (default: dns com checagem de IP). Testes injetam. */
  lookup?: typeof dnsLookup;
  timeoutMs?: number;
  maxBytes?: number;
  /**
   * SOMENTE TESTES: permite `http://127.0.0.1:<porta>` contra um servidor
   * HTTP local (docs/09 §7: "Servidor HTTP local de teste, sem rede externa
   * no CI"). Nunca é passado em produção e NUNCA vem de env — os hosts de
   * produção continuam fixos em código (D11/B5) e HTTPS na porta 443.
   */
  allowLocalHttp?: boolean;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 1_000_000;

/**
 * Classificação de endereços por CIDR (docs/13, MEDIO-1): toda faixa NÃO
 * global é rejeitada. Usa `node:net` (BlockList), sem dependência nova.
 *
 * Normalização: minúsculas, sem zona (`%eth0`), sem colchetes; IPv6 é
 * expandido para 8 grupos; IPv4 embutido (`::ffff:...` e formas hex/dec) é
 * RECLASSIFICADO como IPv4.
 */
const NON_GLOBAL_V4: readonly [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
  ['255.255.255.255', 32],
];

const NON_GLOBAL_V6: readonly [string, number][] = [
  ['::', 128], // não especificado
  ['::1', 128], // loopback
  ['64:ff9b::', 96], // NAT64 well-known prefix (translation)
  ['100::', 64], // discard-only
  ['2001::', 23], // TEREDO/IID-etc (inclui 2001:db8::/32)
  ['2001:db8::', 32], // documentação (subfaixa de 2001::/23)
  ['2002::', 16], // 6to4
  ['fc00::', 7], // unique-local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
];

const v4BlockList = new BlockList();
for (const [subnet, prefix] of NON_GLOBAL_V4) {
  v4BlockList.addSubnet(subnet, prefix, 'ipv4');
}
const v6BlockList = new BlockList();
for (const [subnet, prefix] of NON_GLOBAL_V6) {
  v6BlockList.addSubnet(subnet, prefix, 'ipv6');
}

/** Expande IPv6 para 8 grupos de 16 bits; `null` se inválido. */
export function expandIpv6(input: string): number[] | null {
  let s = input;
  // Forma decimal embutida (::ffff:192.168.1.1) → dois grupos hex:
  const dotted = /^(.+):(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(s);
  if (dotted && dotted[1] !== undefined && dotted[2] !== undefined) {
    const quads = dotted[2].split('.').map((q) => Number(q));
    if (quads.length !== 4 || quads.some((q) => q < 0 || q > 255)) {
      return null;
    }
    const hex = `${(((quads[0] as number) << 8) | (quads[1] as number)).toString(16)}:${(((quads[2] as number) << 8) | (quads[3] as number)).toString(16)}`;
    s = `${dotted[1]}:${hex}`;
  }
  const parts = s.split('::');
  if (parts.length > 2) {
    return null; // '::' só pode aparecer uma vez
  }
  const head = parts[0] === '' ? [] : (parts[0]?.split(':') ?? []);
  const tail =
    parts.length === 2 && parts[1] !== undefined && parts[1] !== '' ? parts[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (parts.length === 2 && missing < 0) {
    return null;
  }
  const groups: string[] =
    parts.length === 2
      ? [...head, ...Array.from({ length: missing }, () => '0'), ...tail]
      : [...head];
  if (groups.length !== 8) {
    return null;
  }
  const out: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) {
      return null;
    }
    out.push(Number.parseInt(group, 16));
  }
  return out;
}

/** IPv4 embutido nos 2 últimos grupos → string decimal. */
function ipv4FromGroups(groups: readonly number[]): string | null {
  const g6 = groups[5];
  const h6 = groups[6];
  const h7 = groups[7];
  if (g6 === undefined || h6 === undefined || h7 === undefined) {
    return null;
  }
  return [(h6 >> 8) & 0xff, h6 & 0xff, (h7 >> 8) & 0xff, h7 & 0xff].join('.');
}

/**
 * Recusa endereços de faixas NÃO globais (docs/13, MEDIO-1): privado,
 * loopback, link-local (incl. metadata), CGNAT, documentação, multicast,
 * 6to4, NAT64/translation e IPv4-mapeado (recursão pela parte IPv4).
 */
export function isForbiddenAddress(ip: string): boolean {
  // Normalização: zona, colchetes, caixa, forma comprimida.
  let candidate = ip.trim().toLowerCase();
  const zone = candidate.indexOf('%');
  if (zone !== -1) {
    candidate = candidate.slice(0, zone);
  }
  if (candidate.startsWith('[') && candidate.endsWith(']')) {
    candidate = candidate.slice(1, -1);
  }
  const family = isIP(candidate);
  if (family === 0) {
    return true; // não é IP
  }
  if (family === 4) {
    return v4BlockList.check(candidate, 'ipv4');
  }
  const groups = expandIpv6(candidate);
  if (groups === null) {
    return true;
  }
  // ::ffff:0:0/96 → RECLASSIFICAR o IPv4 embutido (decimal ou hex):
  const mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (mapped) {
    const embedded = ipv4FromGroups(groups);
    if (embedded === null) {
      return true;
    }
    return v4BlockList.check(embedded, 'ipv4');
  }
  return v6BlockList.check(candidate, 'ipv6');
}

/**
 * Lookup padrão: resolve e recusa endereços proibidos (anti-TOCTOU).
 *
 * Contrato de retorno conforme o pedido do Node (MEDIO-1, correção 17/11/2026):
 * o cliente `http(s).request` chama o lookup custom com `options.all = true`
 * (autoSelectFamily/Happy Eyeballs, ligado por padrão no Node 20+) e EXIGE a
 * resposta em forma de ARRAY `callback(null, LookupAddress[])`; com `all`
 * ausente/false, a forma de endereço único `callback(null, address, family)`.
 * Responder na forma errada faz o `net/tls` receber IP `undefined` e abortar
 * ANTES de abrir conexão (ERR_INVALID_IP_ADDRESS) — por isso a ingestão real
 * nunca conectou (os testes só passavam porque 127.0.0.1 é literal de IP e
 * pula o DNS). A validação fail-closed é a MESMA nas duas formas: TODOS os
 * endereços resolvidos são inspecionados; um único endereço proibido rejeita
 * a resolução inteira (nada é filtrado silenciosamente).
 */
export function safeLookup(): typeof dnsLookup {
  const handler = (
    host: string,
    options: Parameters<typeof dnsLookup>[1],
    callback: (
      err: Error | null,
      address?: string | LookupAddress | LookupAddress[],
      family?: number,
    ) => void,
  ): void => {
    const wantAll = (options as { all?: boolean } | null | undefined)?.all === true;
    dnsLookup(host, { ...options, all: true }, (err, addresses) => {
      if (err) {
        callback(err);
        return;
      }
      const list = addresses ?? [];
      if (list.length === 0) {
        callback(new FetchError('forbidden-address', `DNS sem endereço para ${host}`));
        return;
      }
      for (const entry of list) {
        if (isForbiddenAddress(entry.address)) {
          callback(
            new FetchError(
              'forbidden-address',
              `endereço proibido na resolução de ${host}: ${entry.address}`,
            ),
          );
          return;
        }
      }
      if (wantAll) {
        callback(
          null,
          list.map((e) => ({ address: e.address, family: e.family })),
        );
        return;
      }
      const first = list[0];
      if (!first) {
        callback(new FetchError('forbidden-address', `DNS sem endereço para ${host}`));
        return;
      }
      callback(null, first.address, first.family);
    });
  };
  return handler as unknown as typeof dnsLookup;
}

/**
 * GET de leitura em fonte da allowlist. Devolve status + corpo bruto + sha256.
 * Qualquer violação (URL fora da allowlist, redirect, timeout, corpo grande)
 * lança `FetchError`.
 */
export function fetchSourceJson(url: string, options: FetchOptions = {}): Promise<FetchResult> {
  const allowed = options.allowedHostnames ?? ALLOWED_HOSTNAMES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;

  return new Promise<FetchResult>((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      reject(new FetchError('bad-url', `URL inválida: ${url}`));
      return;
    }
    if (
      options.allowLocalHttp === true &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      parsed.protocol === 'http:'
    ) {
      // Caminho de teste local (http + porta efêmera); hostname continua na allowlist injetada.
      // `localhost` (nome, não literal de IP) permite o teste integrado do
      // caminho do lookup custom com `all: true` (autoSelectFamily).
    } else {
      if (parsed.protocol !== 'https:') {
        reject(new FetchError('bad-url', `só HTTPS é permitido: ${url}`));
        return;
      }
      if (parsed.port !== '' && parsed.port !== '443') {
        reject(new FetchError('bad-url', `só a porta 443 é permitida: ${url}`));
        return;
      }
    }
    if (!allowed.has(parsed.hostname)) {
      reject(new FetchError('bad-url', `hostname fora da allowlist: ${parsed.hostname}`));
      return;
    }
    // F7 (www.caixa.gov.br, restrito por caminho — hosts.ts): quando o
    // chamador EXPLÍCITAMENTE inclui o host na allowlist injetada, o caminho
    // ainda tem de passar pela validação da F7 (página de downloads ou
    // prefixo de arquivos da Timemania). Fora dela, o host nem entra.
    if (parsed.hostname === TIMEMANIA_F7.host) {
      const f7 = checkTimemaniaF7Url(url);
      if (!f7.ok) {
        reject(new FetchError('bad-url', `URL fora da allowlist F7: ${f7.reason}`));
        return;
      }
    }
    if (parsed.username !== '' || parsed.password !== '') {
      reject(new FetchError('bad-url', 'credenciais na URL não são permitidas'));
      return;
    }

    const isLocalTestHttp =
      options.allowLocalHttp === true &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      parsed.protocol === 'http:';
    const doRequest = isLocalTestHttp ? httpRequest : httpsRequest;
    const req = doRequest(
      {
        hostname: parsed.hostname,
        port: isLocalTestHttp ? Number(parsed.port) : 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'portal-loterias-ingest/1',
        },
        lookup: options.lookup ?? safeLookup(),
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          reject(new FetchError('redirect', `redirect recusado (HTTP ${status})`));
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBytes) {
            res.destroy();
            reject(new FetchError('too-large', `corpo excede ${maxBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          resolve({
            status,
            body,
            sha256: createHash('sha256').update(body, 'utf8').digest('hex'),
          });
        });
        res.on('error', (err) => reject(new FetchError('network', String(err))));
      },
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new FetchError('timeout', `timeout de ${timeoutMs} ms`));
    });
    req.on('error', (err) => reject(new FetchError('network', String(err))));
    req.end();
  });
}
