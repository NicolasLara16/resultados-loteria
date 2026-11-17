/**
 * Planejador da ingestão (docs/17 §2.2/§2.3; decisões D53/D54; etapa A3).
 *
 * PURO, sem I/O: nenhuma rede, nenhum relógio real (o instante `now` vem da
 * chamada) e nenhuma aleatoriedade própria (RNG injetado para o full jitter
 * do backoff, §2.3). Consumido pelo `tick`/`daemon` (A5) e pelo status
 * persistido (A4); os testes parametrizam por `listWithData()` e usam
 * relógio/RNG falsos (docs/17 §3.3).
 *
 * Fases (docs/17 §2.2):
 * - `bootstrap`: snapshot vazio → 1 GET de `latest`, grava só o mais novo
 *   (NÃO é backfill; D36 suspenso);
 * - `idle`: antes da janela; verificação diária às 09:00 BRT (1 GET) para
 *   detectar adiamento/concurso extra;
 * - `window`: dia de `nextDrawDate` (D17), polling a cada 10 min até 23:59
 *   (20:00 BRT; 11:00 aos domingos, docs/09 §4.2);
 * - `catch-up`: janela perdida, `nextDrawDate` ausente ou após 23:59 sem
 *   concurso novo — polling com ritmo de 30 min a 2 h (com jitter), sem
 *   limite de dias, sempre contíguo a partir de `lastSaved + 1` (corrige C4);
 * - `partial`: último concurso `parcial` → `refresh-partial` a cada 30 min
 *   por até 48 h; depois o ritmo cai para o de catch-up (o estado `stale`
 *   (D28) é da UI, calculado pelo `DrawService`).
 *
 * Backoff (§2.3): exponencial com FULL JITTER — `rng() × min(cap, 2 min × 2^n)`,
 * cap de 30 min dentro da janela e 2 h fora dela; no máximo 6 tentativas
 * consecutivas por janela antes de cair no ritmo de catch-up.
 *
 * Circuit-breaker por host (§2.3): 5 falhas de rede/5xx seguidas abrem o
 * circuito por 15 min (depois half-open com 1 GET); 403/captcha/ShieldSquare
 * abrem `blocked` por 6 h (regra 7: nunca se tenta contornar); 4xx fora de
 * 403 não alimenta o circuito. Se TODOS os hosts estiverem bloqueados, a
 * próxima tentativa espera o primeiro desbloqueio; com parte bloqueada, as
 * demais fontes seguem a cadeia (D26).
 */

import type { Draw } from '../../lotteries/core/types';
import { ALLOWED_HOSTNAMES } from '../sources/hosts';

/** Fases do planejador (docs/17 §2.2). */
export type IngestPhase = 'bootstrap' | 'idle' | 'window' | 'catch-up' | 'partial';

/** Ação sugerida para o tick (a CLI mapeia para `latest`/`refresh-partial`). */
export type IngestAction = 'bootstrap' | 'latest' | 'refresh-partial' | 'daily-check' | 'none';

/** Estado do circuito de um host (docs/17 §2.3). */
export type CircuitHostState = 'closed' | 'open' | 'half-open' | 'blocked';

export interface HostCircuit {
  /** Falhas consecutivas de rede/5xx (zera no sucesso). */
  failures: number;
  state: CircuitHostState;
  /** ISO: instante até o qual `open`/`blocked` valem; `null` se fechado. */
  openUntil: string | null;
}

/** Circuito por host (chave = hostname da allowlist, hosts.ts). */
export type CircuitMap = Record<string, HostCircuit>;

/**
 * Estado que o planejador lê (persistido em `status.json` pela A4). Campos
 * ausentes = primeira execução. Nunca carrega mensagem crua nem URL de
 * aposta (docs/17 §2.4).
 */
export interface PlannerStatus {
  lastAttemptAt?: string | null;
  lastDailyCheckAt?: string | null;
  lastPartialRefreshAt?: string | null;
  consecutiveFailures?: number;
  /**
   * Tentativas FALHAS consecutivas dentro da janela atual (base do limite de
   * 6, §2.3). Um GET bem-sucedido sem concurso novo NÃO conta (zera): a
   * janela abre antes do sorteio (20:00 × sorteio às 21h, docs/01 §5) e o
   * polling normal de 10 min não pode esgotar o limite antes do resultado.
   */
  windowAttempts?: number;
  /** 429: instante até o qual esperar (`Retry-After`, §2.3). */
  retryAfterAt?: string | null;
  circuit?: CircuitMap;
}

export interface Plan {
  phase: IngestPhase;
  /** ISO (UTC) da próxima tentativa; nunca no passado. */
  dueAt: string;
  action: IngestAction;
  /** Presente quando o backoff por falhas empurrou o `dueAt` (§2.3). */
  backoffMs?: number;
}

export interface PlanOptions {
  /**
   * RNG em [0,1) para o full jitter. OBRIGATÓRIO (pureza, revisão adm-eng):
   * o daemon (A5) injeta o RNG de produção; os testes, um RNG fixo.
   */
  rng: () => number;
}

// --- Constantes do calendário e da rede (docs/17 §2.2/§2.3) -----------------
/** Abertura da janela: 20:00 BRT (11:00 aos domingos, docs/09 §4.2). */
export const WINDOW_START_HOUR = 20;
export const SUNDAY_START_HOUR = 11;
/** Verificação diária: 09:00 BRT (detecta adiamento/concurso extra). */
export const DAILY_CHECK_HOUR = 9;
/** Polling dentro da janela: a cada 10 min (docs/17 §2.2). */
export const WINDOW_POLL_MS = 10 * 60_000;
/** Refresh-partial: a cada 30 min por até 48 h (docs/17 §2.2). */
export const PARTIAL_INTERVAL_MS = 30 * 60_000;
export const PARTIAL_MAX_MS = 48 * 60 * 60_000;
/** Backoff exponencial: base 2 min (docs/17 §2.3). */
export const RETRY_BASE_MS = 2 * 60_000;
/** Cap do backoff: 30 min dentro da janela, 2 h fora dela (docs/17 §2.3). */
export const WINDOW_RETRY_CAP_MS = 30 * 60_000;
export const OUT_WINDOW_RETRY_CAP_MS = 2 * 60 * 60_000;
/** Ritmo do catch-up: piso de 30 min, cap de 2 h (docs/17 §2.2). */
export const CATCH_UP_FLOOR_MS = 30 * 60_000;
/** Máximo de tentativas consecutivas por janela (docs/17 §2.3). */
export const WINDOW_MAX_ATTEMPTS = 6;
/** Circuito: 5 falhas → 15 min; 403/captcha → blocked por 6 h (docs/17 §2.3). */
export const CIRCUIT_FAILURE_THRESHOLD = 5;
export const CIRCUIT_OPEN_MS = 15 * 60_000;
export const CIRCUIT_BLOCKED_MS = 6 * 60 * 60_000;

const HOUR_MS = 3_600_000;

function parseIsoMs(iso: string | null | undefined): number | null {
  if (typeof iso !== 'string' || iso.length === 0) {
    return null;
  }
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Instante absoluto de uma hora do dia em BRT (UTC−3 fixo: o Brasil não tem
 * horário de verão desde 2019). `date` é `YYYY-MM-DD` (D27).
 */
export function brtInstant(date: string, hour: number, minute = 0): Date {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${date}T${hh}:${mm}:00-03:00`);
}

/** Partes locais em America/Sao_Paulo (mesma técnica de service.ts, D28/P7). */
export function brtParts(now: Date): {
  date: string;
  hour: number;
  minute: number;
  weekday: number; // 0 = domingo
} {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  const hourRaw = get('hour');
  const hour = hourRaw === '24' ? 0 : Number(hourRaw);
  const label = get('weekday');
  const weekday =
    label === 'Sun'
      ? 0
      : label === 'Mon'
        ? 1
        : label === 'Tue'
          ? 2
          : label === 'Wed'
            ? 3
            : label === 'Thu'
              ? 4
              : label === 'Fri'
                ? 5
                : 6;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour,
    minute: Number(get('minute')),
    weekday,
  };
}

/**
 * `YYYY-MM-DD` de calendário real, ou `null` (ausente/malformado/inexistente,
 * ex.: `2026-02-30`). Data inválida = sem agenda declarada → catch-up
 * (falha segura; revisão adm-eng).
 */
export function validIsoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : null;
}

/** Dia seguinte (aritmética UTC sobre `YYYY-MM-DD`; sem `Date` local). */
export function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// --- Circuit-breaker por host (docs/17 §2.3) --------------------------------

export function emptyCircuit(): CircuitMap {
  return {};
}

/** Estado EFETIVO do host no instante `now`: `open`/`blocked` vencidos caem para half-open. */
export function hostStateAt(circuit: CircuitMap, host: string, now: Date): CircuitHostState {
  const entry = circuit[host];
  if (!entry) {
    return 'closed';
  }
  if (entry.state === 'open' || entry.state === 'blocked') {
    const until = parseIsoMs(entry.openUntil);
    if (until !== null && now.getTime() >= until) {
      return 'half-open'; // 1 GET de prova (docs/17 §2.3)
    }
    return entry.state;
  }
  return entry.state;
}

/** O host pode receber GET agora? `open`/`blocked` não vencidos = não. */
export function hostAvailableAt(circuit: CircuitMap, host: string, now: Date): boolean {
  const state = hostStateAt(circuit, host, now);
  return state !== 'open' && state !== 'blocked';
}

/** Classe do resultado de um GET, para o circuito. */
export type HostOutcome = 'ok' | 'network' | 'timeout' | 'http-5xx' | 'http-4xx' | 'blocked';

/**
 * Registra o resultado de um GET e devolve um NOVO mapa (imutável; o
 * circuito é parte do status persistido). 403/captcha/ShieldSquare →
 * `blocked` por 6 h imediatamente (regra 7; sem contorno). Falhas de
 * rede/timeout/5xx acumulam; a 5ª consecutiva abre o circuito por 15 min.
 * 4xx fora de 403 (ex.: 404/429) não alimenta o circuito.
 */
export function recordHostOutcome(
  circuit: CircuitMap,
  host: string,
  outcome: HostOutcome,
  now: Date,
): CircuitMap {
  const next: CircuitMap = { ...circuit };
  const prev = next[host] ?? { failures: 0, state: 'closed' as const, openUntil: null };
  if (outcome === 'ok') {
    next[host] = { failures: 0, state: 'closed', openUntil: null };
    return next;
  }
  if (outcome === 'blocked') {
    next[host] = {
      failures: prev.failures,
      state: 'blocked',
      openUntil: new Date(now.getTime() + CIRCUIT_BLOCKED_MS).toISOString(),
    };
    return next;
  }
  if (outcome === 'http-4xx') {
    next[host] = { failures: prev.failures, state: prev.state, openUntil: prev.openUntil };
    return next;
  }
  const failures = prev.failures + 1;
  if (failures >= CIRCUIT_FAILURE_THRESHOLD) {
    next[host] = {
      failures,
      state: 'open',
      openUntil: new Date(now.getTime() + CIRCUIT_OPEN_MS).toISOString(),
    };
  } else {
    next[host] = { failures, state: 'closed', openUntil: null };
  }
  return next;
}

// --- Backoff com full jitter (docs/17 §2.3) ---------------------------------

/** `rng() × min(capMs, 2 min × 2^failures)` — full jitter, cap por contexto. */
export function retryBackoffMs(failures: number, capMs: number, rng: () => number): number {
  const n = Math.max(0, Math.min(Math.floor(failures), 20));
  return Math.round(rng() * Math.min(capMs, RETRY_BASE_MS * 2 ** n));
}

/**
 * Ritmo do catch-up (docs/17 §2.2: "backoff de 30 min até 2 h, com jitter"):
 * full jitter com cap de 2 h e PISO de 30 min — com n = 0 o valor é
 * exatamente 30 min e cresce exponencialmente com as falhas até o cap.
 */
export function catchUpPollMs(failures: number, rng: () => number): number {
  const n = Math.max(0, Math.min(Math.floor(failures), 20));
  const jitter = rng() * Math.min(OUT_WINDOW_RETRY_CAP_MS, RETRY_BASE_MS * 2 ** n);
  return Math.round(Math.max(CATCH_UP_FLOOR_MS, jitter));
}

// --- Planejador (docs/17 §2.2) ----------------------------------------------

/**
 * Calcula a próxima tentativa de UMA modalidade, puramente:
 * `planNext(lastDraw, status, now)` → `{ phase, dueAt }` (+ `action` e
 * `backoffMs` para o log/tick). `lastDraw === null` = snapshot vazio
 * (bootstrap). `status` ausente = primeira execução. Nunca lê disco, rede ou
 * relógio real; nunca muta as entradas.
 */
export function planNext(
  lastDraw: Draw | null,
  status: PlannerStatus | null | undefined,
  now: Date,
  options: PlanOptions,
): Plan {
  const rng = options.rng;
  const nowMs = now.getTime();
  const clampDue = (ms: number): string => new Date(Math.max(nowMs, ms)).toISOString();

  // Relógio que voltou (NTP/VM): âncoras no FUTURO são tratadas como `now`,
  // senão o planejador dormiria horas (revisão adm-eng).
  const anchorMs = (iso: string | null | undefined): number | null => {
    const ms = parseIsoMs(iso);
    return ms === null ? null : Math.min(ms, nowMs);
  };
  const lastAttemptMs = anchorMs(status?.lastAttemptAt);
  const failures = Math.max(0, Math.floor(status?.consecutiveFailures ?? 0));
  const windowAttempts = Math.max(0, Math.floor(status?.windowAttempts ?? 0));
  const circuit = status?.circuit ?? {};

  // --- circuito: só ATRASA se TODOS os hosts estiverem indisponíveis (§2.3:
  // com parte bloqueada/aberta, as demais fontes da cadeia D26 seguem).
  // `open` (15 min) também conta: com todos abertos não há fonte a tentar.
  const hosts = [...ALLOWED_HOSTNAMES];
  const blockedUntilMs: number[] = [];
  for (const host of hosts) {
    if (!hostAvailableAt(circuit, host, now)) {
      const until = parseIsoMs(circuit[host]?.openUntil ?? null);
      if (until !== null && until > nowMs) {
        blockedUntilMs.push(until);
      }
    }
  }
  const allBlocked = hosts.length > 0 && blockedUntilMs.length === hosts.length;

  // --- fase natural (docs/17 §2.2) ---
  let phase: IngestPhase;
  let action: IngestAction;
  let naturalDueMs = nowMs;
  /** `true` na janela: cap de backoff de 30 min (2 h fora dela). */
  let capInWindow = false;

  if (lastDraw === null) {
    // Bootstrap: snapshot vazio → 1 GET de `latest`, grava só o mais novo
    // (docs/17 §2.2; NÃO é backfill, D36 suspenso).
    phase = 'bootstrap';
    action = 'bootstrap';
  } else if (lastDraw.status === 'parcial') {
    phase = 'partial';
    action = 'refresh-partial';
    const anchor = anchorMs(status?.lastPartialRefreshAt) ?? lastAttemptMs;
    // Até 48 h de parcial: 30 min; depois o ritmo cai para o de catch-up
    // (30 min–2 h com jitter; o `stale` (D28) é estado da UI, DrawService).
    const parcialSince = brtInstant(lastDraw.drawDate, WINDOW_START_HOUR, 0).getTime();
    capInWindow = nowMs - parcialSince <= PARTIAL_MAX_MS;
    const pace = capInWindow ? PARTIAL_INTERVAL_MS : catchUpPollMs(failures, rng);
    naturalDueMs = anchor === null ? nowMs : anchor + pace;
    // Parcial NÃO pode bloquear o próximo concurso (revisão adm-eng, regressão
    // de C4): aberta (ou perdida) a janela do `nextDrawDate`, a ação vira
    // `latest` — o tick (A5) roda `latest` e, havendo parcial, `refresh-partial`.
    const next = validIsoDate(lastDraw.nextDrawDate);
    if (next !== null) {
      const local = brtParts(now);
      const start = local.weekday === 0 ? SUNDAY_START_HOUR : WINDOW_START_HOUR;
      if (local.date > next || (local.date === next && local.hour >= start)) {
        action = 'latest';
      }
    }
  } else {
    const nextDrawDate = validIsoDate(lastDraw.nextDrawDate);
    if (nextDrawDate === null) {
      // Sem agenda declarada: catch-up (corrige C4 — nunca mais "sai sem
      // fazer nada"). Sem tentativa anterior, a 1ª sondagem é imediata.
      phase = 'catch-up';
      action = 'latest';
      naturalDueMs = lastAttemptMs === null ? nowMs : lastAttemptMs + catchUpPollMs(failures, rng);
    } else {
      const local = brtParts(now);
      if (local.date > nextDrawDate) {
        // Janela perdida (C4): catch-up até chegar concurso novo, sem
        // limite de dias. Sem tentativa anterior, a 1ª sondagem é imediata.
        phase = 'catch-up';
        action = 'latest';
        naturalDueMs =
          lastAttemptMs === null ? nowMs : lastAttemptMs + catchUpPollMs(failures, rng);
      } else if (local.date === nextDrawDate) {
        const startHour = local.weekday === 0 ? SUNDAY_START_HOUR : WINDOW_START_HOUR;
        if (local.hour >= startHour) {
          // Janela: polling a cada 10 min; após 6 tentativas seguidas, cai
          // no ritmo de catch-up (docs/17 §2.3).
          phase = 'window';
          action = 'latest';
          capInWindow = true;
          if (lastAttemptMs === null) {
            naturalDueMs = nowMs; // 1ª tentativa da janela: imediata
          } else {
            naturalDueMs =
              windowAttempts >= WINDOW_MAX_ATTEMPTS && failures > 0
                ? lastAttemptMs + catchUpPollMs(windowAttempts, rng)
                : lastAttemptMs + WINDOW_POLL_MS;
          }
        } else {
          // Antes da janela no próprio dia: idle; acorda na verificação
          // diária das 09:00 (se ainda não houve hoje) ou na abertura.
          phase = 'idle';
          const checkedMs = anchorMs(status?.lastDailyCheckAt) ?? lastAttemptMs;
          const daily09 = brtInstant(local.date, DAILY_CHECK_HOUR, 0).getTime();
          const windowStart = brtInstant(local.date, startHour, 0).getTime();
          if (checkedMs === null || checkedMs < daily09) {
            action = 'daily-check';
            naturalDueMs = Math.min(daily09, windowStart);
          } else {
            action = 'none';
            naturalDueMs = windowStart;
          }
        }
      } else {
        // Dia futuro: idle; verificação diária às 09:00 BRT (1 GET) para
        // detectar adiamento ou concurso extra (docs/17 §2.2).
        phase = 'idle';
        const checkedMs = anchorMs(status?.lastDailyCheckAt) ?? lastAttemptMs;
        const today09 = brtInstant(local.date, DAILY_CHECK_HOUR, 0).getTime();
        if (checkedMs === null || checkedMs < today09) {
          action = 'daily-check';
          naturalDueMs = today09;
        } else {
          action = 'none';
          naturalDueMs = brtInstant(nextDay(local.date), DAILY_CHECK_HOUR, 0).getTime();
        }
      }
    }
  }

  // --- backoff por falhas (§2.3): aplica sobre a fase natural. Dentro da
  // janela o cap é 30 min; após 6 tentativas da janela, o ritmo vira o de
  // catch-up (piso 30 min, cap 2 h).
  let backoffMs: number | undefined;
  if (failures > 0 && lastAttemptMs !== null) {
    backoffMs = retryBackoffMs(
      failures,
      capInWindow ? WINDOW_RETRY_CAP_MS : OUT_WINDOW_RETRY_CAP_MS,
      rng,
    );
    if (capInWindow && windowAttempts >= WINDOW_MAX_ATTEMPTS) {
      backoffMs = Math.max(backoffMs, catchUpPollMs(windowAttempts, rng));
    }
    naturalDueMs = Math.max(naturalDueMs, lastAttemptMs + backoffMs);
  }

  // --- 429 (Retry-After) e circuito totalmente bloqueado ---
  const retryAfterMs = parseIsoMs(status?.retryAfterAt ?? null);
  if (retryAfterMs !== null) {
    naturalDueMs = Math.max(naturalDueMs, retryAfterMs);
  }
  if (allBlocked) {
    naturalDueMs = Math.max(naturalDueMs, Math.min(...blockedUntilMs));
  }

  const plan: Plan = { phase, dueAt: clampDue(naturalDueMs), action };
  if (backoffMs !== undefined) {
    plan.backoffMs = backoffMs;
  }
  return plan;
}

/** Minuto em ms (utilidade de teste/documentação). */
export const MINUTE_MS = 60_000;
/** Hora em ms. */
export { HOUR_MS };
