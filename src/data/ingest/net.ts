/**
 * Guardião de rede da ingestão (docs/09 §4.3; docs/17 §2.3, D54; achado
 * MEDIO do auditor-seg, docs/13 "Auditoria da correção de atualização"):
 * ÚNICA implementação do espaçamento global e do circuit-breaker, usada
 * tanto pelo worker (tick/daemon, A5) quanto pelos comandos diretos da CLI
 * (`latest`, `contest`, `auto`, `reconcile`) — a cadeia de fontes de UM
 * concurso também espera 1 req/5 s entre tentativas, e HTTP 403/captcha
 * BLOQUEIA o host para o resto da execução (regra 7: nunca se tenta de
 * novo, nunca se contorna).
 *
 * - Fila global (`GlobalRateLimiter`): 1 req/5 s entre QUAISQUER GETs do
 *   processo; relógio e espera INJETÁVEIS (a suíte não atrasa e mede o
 *   espaçamento no relógio falso).
 * - `guardFetch` embrulha qualquer `FetchFn`: pula host com circuito
 *   `open`/`blocked` sem GET, aplica a fila, classifica o resultado
 *   (403/captcha/ShieldSquare → `blocked` 6 h; 5xx/rede/timeout alimentam
 *   o contador; 4xx fora de 403 não alimenta) e registra no circuito da
 *   execução com log `ingest.circuit`.
 * - Nenhum dado de aposta e nenhuma URL com segredo nos logs.
 *
 * Alcançável pela CLI: imports relativos, sem `@/`, sem `server-only` (D26).
 */

import type { LotteryId } from '../../lotteries/core/types';
import { ALLOWED_HOSTNAMES } from '../sources/hosts';
import { FetchError, type FetchResult } from '../sources/http';
import { hostAvailableAt, recordHostOutcome, type CircuitMap, type HostOutcome } from './schedule';

/** Tipo do logger JSON (uma linha por evento; implementado em run.ts). */
export type IngestLog = (event: string, fields?: Record<string, unknown>) => void;

/** Espaçamento GLOBAL padrão (regra 7 da equipe; D30/D54): 1 req/5 s. */
export const DEFAULT_SPACING_MS = 5_000;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Espera padrão de produção (testes injetam uma espera que avança o relógio). */
export function productionSleep(ms: number): Promise<void> {
  return defaultSleep(ms);
}

/** Fila global de 1 req/5 s (docs/17 §2.3): única por processo/passada. */
export class GlobalRateLimiter {
  private lastRequestMs: number | null = null;

  constructor(
    private readonly now: () => Date,
    private readonly sleep: (ms: number) => Promise<void>,
    private readonly spacingMs: number,
  ) {}

  async acquire(): Promise<void> {
    if (this.lastRequestMs !== null) {
      const wait = this.lastRequestMs + this.spacingMs - this.now().getTime();
      if (wait > 0) {
        await this.sleep(wait);
      }
    }
    this.lastRequestMs = this.now().getTime();
  }
}

/** 403 ou corpo com captcha/ShieldSquare = anti-bot (regra 7: sem contorno). */
export function classifyResult(status: number, body: string): HostOutcome {
  if (status === 403 || /shieldsquare|captcha/i.test(body)) {
    return 'blocked';
  }
  if (status === 429) {
    return 'http-4xx'; // 4xx fora de 403 não alimenta o circuito (A3)
  }
  if (status >= 500) {
    return 'http-5xx';
  }
  if (status >= 400) {
    return 'http-4xx';
  }
  return 'ok';
}

/** Mensagem de fonte pulada por circuito (vai no log de fonte falha). */
export const CIRCUIT_SKIP_MESSAGE =
  'fonte pulada: circuito aberto/bloqueado para o host (docs/17 §2.3)';

/**
 * Guarda de UMA execução: fila global + circuito mutável + relógio. Comandos
 * diretos criam o seu (circuito começa vazio e morre com o processo); o
 * worker (tick) cria um POR MODALIDADE compartilhando a MESMA fila e
 * apontando o circuito para o estado persistido.
 */
export interface FetchGuard {
  limiter: GlobalRateLimiter;
  /** Mapa de circuito DA EXECUÇÃO (mutável; o tick lê daqui pós-tentativa). */
  circuit: CircuitMap;
  now: () => Date;
  lottery: LotteryId;
  log: IngestLog;
  /**
   * 429 (revisão adm-eng): instante até o qual esperar quando o
   * `Retry-After` não é legível; preenchido pelo `guardFetch`.
   */
  retryAfterAt?: string;
  /**
   * D69: hostname do PRIMEIRO sinal de anti-bot (403/captcha/ShieldSquare)
   * desta execução; `undefined` enquanto não houver. `fetchContest` para a
   * execução inteira ao vê-lo.
   */
  antiBotHit?: string;
}

export interface FetchGuardOptions {
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  spacingMs?: number;
  log?: IngestLog;
  lottery: LotteryId;
  /** Circuito inicial (tick: estado persistido; comandos diretos: vazio). */
  circuit?: CircuitMap;
  /** Fila JÁ CRIADA (tick compartilha a fila global do tick entre modalidades). */
  limiter?: GlobalRateLimiter;
}

export function createFetchGuard(options: FetchGuardOptions): FetchGuard {
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? productionSleep;
  return {
    limiter:
      options.limiter ?? new GlobalRateLimiter(now, sleep, options.spacingMs ?? DEFAULT_SPACING_MS),
    circuit: options.circuit ?? {},
    now,
    lottery: options.lottery,
    log: options.log ?? (() => {}),
  };
}

/** Espera conservadora após 429 sem `Retry-After` legível (revisão adm-eng). */
export const RETRY_AFTER_FALLBACK_MS = 15 * 60_000;

/** 429 (revisão adm-eng): espera conservadora até o header `Retry-After`
 * ficar legível no cliente HTTP. Vale para TODA a CLI (net.ts). */
function noteRetryAfter(guard: FetchGuard, now: Date): void {
  guard.retryAfterAt = new Date(now.getTime() + RETRY_AFTER_FALLBACK_MS).toISOString();
}

/**
 * Embrulha `base` com o guarda: pula host indisponível (circuito), espera a
 * fila global, registra o resultado no circuito (log `ingest.circuit`) e
 * propaga o erro. Este é o ÚNICO caminho por onde a CLI alcança a rede.
 *
 * D69 (parada global em anti-bot): no PRIMEIRO sinal de anti-bot
 * (403/captcha/ShieldSquare em qualquer fonte), `guard.antiBotHit` guarda o
 * host — `fetchContest` (run.ts) PARA a execução inteira ao vê-lo (regra 7:
 * nunca se contorna, nunca se tenta outra fonte na mesma execução).
 */
export function guardFetch(guard: FetchGuard, base: FetchFnLike): FetchFnLike {
  return async (url: string): Promise<FetchResult> => {
    const host = new URL(url).hostname;
    if (!hostAvailableAt(guard.circuit, host, guard.now())) {
      throw new Error(CIRCUIT_SKIP_MESSAGE);
    }
    await guard.limiter.acquire();
    let outcome: HostOutcome;
    try {
      const result = await base(url);
      outcome = classifyResult(result.status, result.body);
      if (result.status === 429) {
        noteRetryAfter(guard, guard.now());
      }
      guard.circuit = recordHostOutcome(guard.circuit, host, outcome, guard.now());
      if (outcome === 'blocked' && guard.antiBotHit === undefined) {
        guard.antiBotHit = host; // PRIMEIRO sinal de anti-bot (D69)
      }
      if (outcome !== 'ok' || (guard.circuit[host]?.state ?? 'closed') !== 'closed') {
        guard.log('ingest.circuit', {
          lottery: guard.lottery,
          host,
          outcome,
          state: guard.circuit[host]?.state,
        });
      }
      return result;
    } catch (err) {
      outcome = err instanceof FetchError && err.code === 'timeout' ? 'timeout' : 'network';
      guard.circuit = recordHostOutcome(guard.circuit, host, outcome, guard.now());
      guard.log('ingest.circuit', {
        lottery: guard.lottery,
        host,
        outcome,
        state: guard.circuit[host]?.state,
      });
      throw err;
    }
  };
}

/** Assinatura de fonte de rede (igual ao `FetchFn` de run.ts). */
export type FetchFnLike = (url: string) => Promise<FetchResult>;

/** TODOS os hosts da allowlist estão `open`/`blocked` (nada a tentar)? */
export function allHostsUnavailable(circuit: CircuitMap, now: Date): boolean {
  const hosts = [...ALLOWED_HOSTNAMES];
  return hosts.length > 0 && hosts.every((host) => !hostAvailableAt(circuit, host, now));
}
