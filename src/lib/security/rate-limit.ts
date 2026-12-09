/**
 * Rate limit em memória para as rotas CARAS (M-2 do docs/13 "M auditoria
 * final"): a API de resultados (caminho /api/) e o conferidor
 * (/conferir e /<loteria>/conferir) — o conferidor faz SSR por GET (J:
 * satura ~88 rps/núcleo) e, sem CDN implantada, a origem precisa de defesa
 * própria.
 *
 * - **Defesa em PROFUNDIDADE** (docs/21 §5, docs/04): a camada de borda
 *   (Cloudflare/Traefik) continua obrigatória; este limitador cobre a origem
 *   enquanto a borda não existe. Páginas informativas NUNCA são limitadas
 *   (custo delas é de cache, docs/21 §5).
 * - **Janela fixa por identificador** (memória limitada e previsível): 60
 *   req/min por IP por padrão (docs/21 §5 R1); configurável por env
 *   (`RATE_LIMIT_API_PER_MINUTE`, `RATE_LIMIT_CONFERIR_PER_MINUTE`; valores
 *   inválidos/ausentes caem no padrão conservador).
 * - **IP só de proxy CONFIÁVEL**: com `TRUST_PROXY=1` o identificador vem do
 *   primeiro IP de `x-forwarded-for` (IP real injetado pelo Traefik,
 *   docs/21 §1.4); sem isso NÃO se confia em header (spoofable) e TODOS os
 *   clientes caem num único balde anônimo — conservador por construção.
 * - **Sem vazamento de memória:** a varredura descarta janelas expiradas
 *   quando o mapa passa do teto (sem timers — middleware não deve agendar).
 * - **Privacidade (docs/04):** nada é logado — nem IP bruto, nem aposta.
 * - Estouro → 429 com `Retry-After` (segundos até a janela virar).
 *
 * Puro/injetável (`now`, `env`) para os testes; o `src/proxy.ts` conecta.
 */

import { createNonce, securityHeaders, type RouteClass } from './headers';

/** Janela fixa em milissegundos. */
export const WINDOW_MS = 60_000;

/** Padrões conservadores (docs/21 §5 R1: 60 req/min por IP). */
export const DEFAULT_API_LIMIT = 60;
export const DEFAULT_CONFERIR_LIMIT = 60;

/** Teto de entradas antes da varredura (memória limitada). */
export const MAX_ENTRIES = 10_000;

/** Balde compartilhado de overflow (IDs novos quando o teto está cheio). */
export const OVERFLOW_BUCKET = '_overflow';

export interface RateLimitConfig {
  api: number;
  conferir: number;
  trustProxy: boolean;
}

/** Config por env; ausente/inválida → padrão conservador (nunca ilimitado). */
export function rateLimitConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): RateLimitConfig {
  return {
    api: positiveInt(env.RATE_LIMIT_API_PER_MINUTE) ?? DEFAULT_API_LIMIT,
    conferir: positiveInt(env.RATE_LIMIT_CONFERIR_PER_MINUTE) ?? DEFAULT_CONFERIR_LIMIT,
    trustProxy: env.TRUST_PROXY === '1',
  };
}

function positiveInt(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
}

/** Rota carrega? Só `api` e `ferramentas` (conferir); informativas NUNCA. */
export function isRateLimitedRoute(routeClass: RouteClass): boolean {
  return routeClass === 'api' || routeClass === 'ferramentas';
}

export function limitFor(routeClass: 'api' | 'ferramentas', config: RateLimitConfig): number {
  return routeClass === 'api' ? config.api : config.conferir;
}

/**
 * Identificador do cliente: com `TRUST_PROXY=1`, o PRIMEIRO IP de
 * `x-forwarded-for` (o proxy de borda injeta o IP real e limpa spoofing);
 * sem isso, balde anônimo compartilhado — header de cliente é spoofable e
 * não se confia nele. O identificador nunca é logado (docs/04).
 */
export function clientIdentifier(
  headers: { get(name: string): string | null },
  config: RateLimitConfig,
): string {
  if (config.trustProxy) {
    const forwarded = headers.get('x-forwarded-for');
    if (forwarded !== null && forwarded !== '') {
      const first = forwarded.split(',')[0]?.trim();
      if (first !== undefined && first !== '') {
        return first;
      }
    }
  }
  return 'anon';
}

export interface RateLimitResult {
  allowed: boolean;
  /** Requisições que ainda cabem na janela atual (0 quando negado). */
  remaining: number;
  /** Segundos até a janela virar (para o header `Retry-After` do 429). */
  retryAfterSeconds: number;
}

interface WindowEntry {
  /** Início da janela (ms). */
  start: number;
  count: number;
}

/**
 * Limitador de janela fixa por identificador, em memória do processo.
 * Instância por instância do servidor (Next/standalone: uma por container) —
 * suficiente como defesa de origem; a agregação por IP real continua na borda.
 */
export class FixedWindowRateLimiter {
  private readonly entries = new Map<string, WindowEntry>();

  constructor(
    private readonly maxEntries: number = MAX_ENTRIES,
    private readonly windowMs: number = WINDOW_MS,
  ) {
    // Slot RESERVADO do overflow (fecho M-2): existe desde a criação, então
    // IDs novos com o teto cheio NUNCA precisam evictar um cliente já
    // registrado — o mapa nunca passa do teto e os mapeados seguem contados.
    this.entries.set(OVERFLOW_BUCKET, { start: 0, count: 0 });
  }

  /** Consume 1 requisição do identificador; decide e devolve o veredicto. */
  check(identifier: string, limitPerMinute: number, nowMs: number = Date.now()): RateLimitResult {
    this.prune(nowMs);
    let key = identifier;
    if (!this.entries.has(key) && this.entries.size >= this.maxEntries) {
      // TETO REAL: sem vaga para um ID NOVO, ele entra no balde compartilhado
      // de overflow — o mapa NUNCA passa do teto; clientes já registrados
      // continuam contados normalmente. Sob ataque com muitos IDs ativos, os
      // novos desconhecidos dividem um único balde (conserva os legítimos).
      key = OVERFLOW_BUCKET;
    }
    const entry = this.entries.get(key);
    if (entry === undefined || nowMs - entry.start >= this.windowMs) {
      this.entries.set(key, { start: nowMs, count: 1 });
      return { allowed: true, remaining: limitPerMinute - 1, retryAfterSeconds: 0 };
    }
    if (entry.count >= limitPerMinute) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.start + this.windowMs - nowMs) / 1000)),
      };
    }
    entry.count += 1;
    return {
      allowed: true,
      remaining: limitPerMinute - entry.count,
      retryAfterSeconds: 0,
    };
  }

  /** Tamanho atual (diagnóstico/testes). */
  get size(): number {
    return this.entries.size;
  }

  /**
   * Varredura: descarta janelas expiradas. Só roda quando o mapa CHEGA ao
   * teto (custo amortizado; sem timers no middleware). Com o balde de
   * overflow (teto real), `size` nunca passa de `maxEntries`; o slot
   * reservado é re-semeado após a varredura.
   */
  private prune(nowMs: number): void {
    if (this.entries.size < this.maxEntries) {
      return;
    }
    for (const [id, entry] of this.entries) {
      if (nowMs - entry.start >= this.windowMs) {
        this.entries.delete(id);
      }
    }
    if (!this.entries.has(OVERFLOW_BUCKET)) {
      this.entries.set(OVERFLOW_BUCKET, { start: nowMs, count: 0 });
    }
  }
}

/** Limiter compartilhado do processo (o proxy o consome por request). */ let sharedLimiter: FixedWindowRateLimiter | null =
  null;

export function sharedRateLimiter(): FixedWindowRateLimiter {
  if (sharedLimiter === null) {
    sharedLimiter = new FixedWindowRateLimiter();
  }
  return sharedLimiter;
}

/** Reset SOMENTE para testes (a instância vive por processo). */
export function resetSharedRateLimiter(): void {
  sharedLimiter = null;
}

/** Corpo FIXO do 429 (sem IP, sem aposta, sem detalhe interno). */
const RATE_LIMITED_BODY = JSON.stringify({
  apiVersion: 1,
  error: { code: 'rate-limited', message: 'Muitas requisições. Tente novamente em instantes.' },
});

/**
 * Resposta 429 com os MESMOS securityHeaders/CSP da classe da rota (fecho
 * M-2: antes o 429 saía antes de `securityHeaders`), mantendo corpo fixo,
 * `no-store` e `Retry-After`. A classe `ferramentas` recebe um nonce
 * recém-gerado (a página não renderiza, mas a CSP sai coerente). Nada é
 * logado (docs/04).
 */
export function rateLimitedResponse(
  routeClass: 'api' | 'ferramentas',
  retryAfterSeconds: number,
  isDev = false,
): Response {
  const nonce = routeClass === 'ferramentas' ? createNonce() : undefined;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    ...securityHeaders(routeClass, { nonce, isDev }),
    'Cache-Control': 'no-store',
    'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))),
  };
  return new Response(RATE_LIMITED_BODY, { status: 429, headers });
}
