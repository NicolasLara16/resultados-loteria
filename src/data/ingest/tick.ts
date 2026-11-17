/**
 * Tick do worker de ingestão (docs/17 §2.1–§2.3, D52–D54; etapa A5).
 *
 * - `tickOnce`: UMA passada pelas modalidades (`listEnabled()` por padrão,
 *   escolha registrada em docs/17 §6.2): para cada uma, planeja com
 *   `planNext` (A3, puro), decide "venceu?", tenta (reusando `runLatest`/
 *   `runRefreshPartial` do run.ts) e grava o status por `writeStatus` (A4)
 *   SEMPRE DENTRO do `withLock` da modalidade (D23; revisão adm-eng).
 * - `runDaemon`: laço de longa duração — um tick a cada passada, depois
 *   dorme até o menor `nextAttemptAt` persistido (fatias de ≤ 60 s) ou até
 *   SIGTERM/SIGINT; encerramento limpo: a tentativa EM CURSO termina
 *   (requisição concluída), o lock é liberado pelo `finally` do `withLock`
 *   e o processo sai com 0.
 *
 * Rede: fila global de 1 req/5 s (regra 7; D30/D54) compartilhada por TODAS
 * as modalidades da passada — o espaçamento vive NO fetch embrulhado, único
 * ponto por onde a CLI alcança a rede. Circuit-breaker por host (A3):
 * hosts `open`/`blocked` são PULADOS sem GET; 403/captcha/ShieldSquare →
 * `blocked` por 6 h; as demais fontes da cadeia D26 seguem. Isolamento por
 * modalidade: exceção/erro em uma NÃO impede as outras. Lock ocupado
 * (`LockBusyError` no persist): a modalidade é PULADA com `errorClass:
 * 'lock'` e o status NÃO é regravado (quem detém o lock publica o seu).
 *
 * Revisão da A3 (obrigatório aqui): `windowAttempts` conta FALHAS
 * consecutivas na janela — um GET bem-sucedido SEM novidade ZERA o
 * contador; a fase `partial` com janela aberta/perdida roda `latest` e,
 * havendo parcial pendente, `refresh-partial`.
 *
 * Logs JSON: `ingest.tick`, `ingest.attempt`, `ingest.backoff`,
 * `ingest.circuit`, `ingest.summary` (docs/17 §3.1 A5).
 *
 * Alcançável pela CLI: imports relativos, sem `@/`, sem `server-only` (D26).
 */

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { ALLOWED_HOSTNAMES } from '../sources/hosts';
import { FetchError, type FetchResult } from '../sources/http';
import { LockBusyError, readExisting, SnapshotCorruptError, withLock } from '../repository/store';
import {
  hostAvailableAt,
  hostStateAt,
  planNext,
  recordHostOutcome,
  type CircuitMap,
  type HostOutcome,
} from './schedule';
import {
  defaultStatus,
  readStatus,
  writeStatus,
  type IngestErrorClass,
  type IngestStatus,
} from './status';
import {
  createLogger,
  defaultFetch,
  EXIT_ALL_SOURCES_FAILED,
  EXIT_LOCK_BUSY,
  EXIT_OK,
  EXIT_PAYLOAD_REJECTED,
  EXIT_SNAPSHOT_CORRUPT,
  runLatest,
  runRefreshPartial,
  type CliOptions,
  type FetchFn,
  type IngestLog,
} from './run';

/** Espaçamento GLOBAL entre GETs (regra 7 da equipe; D30/D54): 1 req/5 s. */
export const TICK_SPACING_MS = 5_000;
/** Fatia máxima de espera do daemon (SIGTERM responsivo). */
export const DAEMON_MAX_SLEEP_MS = 60_000;
/**
 * Espera MÍNIMA entre passadas (revisão adm-eng): sem isso, um status que
 * não é regravado (lock ocupado) ou um `nextAttemptAt` já vencido mas
 * `not-due` no plano faria o daemon girar em laço apertado. Também garante
 * o espaçamento de 5 s entre a última requisição de uma passada e a
 * primeira da seguinte (o limitador é por passada).
 */
export const DAEMON_MIN_SLEEP_MS = TICK_SPACING_MS;

const CIRCUIT_SKIP = 'fonte pulada: circuito aberto/bloqueado para o host (docs/17 §2.3)';

export interface TickOptions {
  dataDir: string;
  /** Modalidades da passada (o CLI resolve: listEnabled/—all-data/--lottery). */
  lotteries: LotteryId[];
  /** Relógio INJETÁVEL (testes; produção: `() => new Date()`). */
  now?: () => Date;
  /** RNG do full jitter (injeção; produção `Math.random`). */
  rng?: () => number;
  /** Fonte de rede INJETÁVEL (testes; produção: cadeia D26). */
  fetchFn?: FetchFn;
  /** Espera INJETÁVEL (testes avançam o relógio falso aqui). */
  sleep?: (ms: number) => Promise<void>;
  /** Logger INJETÁVEL (padrão: JSON no stdout, como run.ts). */
  log?: IngestLog;
  /** Espaçamento global (padrão 5 s; testes usam o relógio falso). */
  spacingMs?: number;
  catchUpGapLimit?: number;
  dryRun?: boolean;
}

export interface TickSummary {
  lotteries: LotteryId[];
  /** Tentativas de fato (ok + failed + lock). */
  attempted: number;
  ok: number;
  failed: number;
  lock: number;
  /** Modalidades vencidas (dueAt no futuro): nada a fazer agora. */
  notDue: number;
  durationMs: number;
}

type AttemptOutcome = 'ok' | 'failed' | 'lock' | 'not-due';

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Fila global de 1 req/5 s (docs/17 §2.3): única por passada/tick. */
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
function classifyResult(status: number, body: string): HostOutcome {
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

interface FetchWrapRefs {
  circuit: CircuitMap;
  /**
   * 429 (revisão adm-eng): o `FetchResult` não expõe `Retry-After`, então a
   * espera é CONSERVADORA (15 min) até o cliente HTTP expor o cabeçalho.
   */
  retryAfterAt?: string;
}

/** Espera conservadora após 429 sem `Retry-After` legível (revisão adm-eng). */
export const RETRY_AFTER_FALLBACK_MS = 15 * 60_000;

/**
 * Fetch embrulhado da tentativa: filtra hosts com circuito indisponível
 * (sem GET), aplica a fila global e registra o resultado no circuito da
 * modalidade (log `ingest.circuit`). O `run.ts` vê só um `FetchFn`.
 */
function wrapFetch(
  base: FetchFn,
  limiter: GlobalRateLimiter,
  refs: FetchWrapRefs,
  lottery: LotteryId,
  now: () => Date,
  log: IngestLog,
): FetchFn {
  return async (url: string): Promise<FetchResult> => {
    const host = new URL(url).hostname;
    if (!hostAvailableAt(refs.circuit, host, now())) {
      throw new Error(CIRCUIT_SKIP);
    }
    await limiter.acquire();
    let outcome: HostOutcome;
    try {
      const result = await base(url);
      outcome = classifyResult(result.status, result.body);
      if (result.status === 429) {
        refs.retryAfterAt = new Date(now().getTime() + RETRY_AFTER_FALLBACK_MS).toISOString();
      }
      refs.circuit = recordHostOutcome(refs.circuit, host, outcome, now());
      if (outcome !== 'ok' || (refs.circuit[host]?.state ?? 'closed') !== 'closed') {
        log('ingest.circuit', { lottery, host, outcome, state: refs.circuit[host]?.state });
      }
      return result;
    } catch (err) {
      outcome = err instanceof FetchError && err.code === 'timeout' ? 'timeout' : 'network';
      refs.circuit = recordHostOutcome(refs.circuit, host, outcome, now());
      log('ingest.circuit', { lottery, host, outcome, state: refs.circuit[host]?.state });
      throw err;
    }
  };
}

/**
 * TODOS os hosts em `blocked` (anti-bot, 403/captcha)? Revisão adm-eng: só
 * isso vira `errorClass: 'blocked'`; todos `open` (15 min por falha de rede/
 * 5xx) é indisponibilidade comum e segue `network` — a UI não deve anunciar
 * bloqueio quando a fonte só está fora do ar.
 */
function allHostsBlocked(circuit: CircuitMap, now: Date): boolean {
  const hosts = [...ALLOWED_HOSTNAMES];
  return hosts.length > 0 && hosts.every((host) => hostStateAt(circuit, host, now) === 'blocked');
}

/** Último Draw do snapshot (ou `null`); corrompido sinaliza via `corrupt`. */
function lastDrawOf(
  dataDir: string,
  lottery: LotteryId,
): { draw: Draw | null; corrupt: boolean; lastContest: number } {
  try {
    const existing = readExisting(dataDir, lottery);
    const draws = existing.draws;
    const last = draws.length > 0 ? (draws[draws.length - 1] as Draw) : null;
    return { draw: last, corrupt: false, lastContest: existing.meta?.lastContest ?? 0 };
  } catch (err) {
    if (err instanceof SnapshotCorruptError) {
      return { draw: null, corrupt: true, lastContest: 0 };
    }
    throw err;
  }
}

const noopDelay = async (): Promise<void> => {};

interface AttemptContext {
  dataDir: string;
  now: () => Date;
  rng: () => number;
  fetchFn: FetchFn;
  limiter: GlobalRateLimiter;
  log: IngestLog;
  spacingMs: number;
  catchUpGapLimit?: number;
  dryRun: boolean;
}

/**
 * Tentativa de UMA modalidade (isolada): planeja, decide, tenta e grava o
 * status sob o lock. Nunca lança para erros previstos (fontes/lock/gap) —
 * devolve o desfecho; exceções inesperadas sobem para `tickOnce` (que
 * isola a modalidade com `errorClass: 'io'`).
 */
async function attemptModality(ctx: AttemptContext, lottery: LotteryId): Promise<AttemptOutcome> {
  const log = ctx.log;
  const attemptStart = ctx.now();

  const before = lastDrawOf(ctx.dataDir, lottery);
  const persisted = readStatus(ctx.dataDir, lottery) ?? defaultStatus(lottery, attemptStart);
  const refs: FetchWrapRefs = { circuit: persisted.circuit ?? {} };

  // Snapshot corrompido (falha fechada, D23): NÃO busca; registra e recua.
  if (before.corrupt) {
    const failures = (persisted.consecutiveFailures ?? 0) + 1;
    const failingStatus = {
      ...persisted,
      lastAttemptAt: attemptStart.toISOString(),
      consecutiveFailures: failures,
      windowAttempts: (persisted.windowAttempts ?? 0) + (persisted.phase === 'window' ? 1 : 0),
      health: failures >= 3 ? ('failing' as const) : ('retrying' as const),
      errorClass: 'consistency' as IngestErrorClass,
      circuit: refs.circuit,
      updatedAt: attemptStart.toISOString(),
    };
    const plan = planNext(null, failingStatus, attemptStart, { rng: ctx.rng });
    failingStatus.nextAttemptAt = plan.dueAt;
    failingStatus.phase = plan.phase;
    await writeStatusUnderLock(ctx, lottery, failingStatus);
    log('ingest.attempt', {
      lottery,
      phase: plan.phase,
      exitCode: EXIT_SNAPSHOT_CORRUPT,
      errorClass: 'consistency',
    });
    return 'failed';
  }

  // 1) Plano (A3, puro; revisão adm-eng: rng obrigatório).
  const plan = planNext(before.draw, persisted, attemptStart, { rng: ctx.rng });
  if (plan.backoffMs !== undefined) {
    log('ingest.backoff', {
      lottery,
      backoffMs: plan.backoffMs,
      consecutiveFailures: persisted.consecutiveFailures ?? 0,
      phase: plan.phase,
    });
  }
  const dueMs = Date.parse(plan.dueAt);
  if (ctx.now().getTime() < dueMs) {
    log('ingest.tick', { lottery, phase: plan.phase, skipped: 'not-due', dueAt: plan.dueAt });
    return 'not-due';
  }

  // 2) Tentativa (reusa runLatest/runRefreshPartial; espaçamento global no
  // fetch embrulhado — o delay interno do run.ts fica no-op aqui).
  log('ingest.tick', {
    lottery,
    phase: plan.phase,
    action: plan.action,
    startedAt: attemptStart.toISOString(),
  });
  const fetch = wrapFetch(ctx.fetchFn, ctx.limiter, refs, lottery, ctx.now, log);
  const events: { event: string }[] = [];
  const attemptLog: IngestLog = (event, fields) => {
    events.push({ event });
    log(event, fields);
  };
  const options: CliOptions = {
    dataDir: ctx.dataDir,
    lottery,
    dryRun: ctx.dryRun,
    catchUpGapLimit: ctx.catchUpGapLimit,
    delayMs: noopDelay,
    log: attemptLog,
  };

  let exitCode: number;
  try {
    exitCode = await runLatest(options, fetch);
    // Revisão A3: fase `partial` com janela aberta/perdida → ação `latest`;
    // o tick roda `latest` e, havendo parcial pendente, `refresh-partial`.
    if (exitCode === EXIT_OK && plan.phase === 'partial' && plan.action === 'latest') {
      const refresh = await runRefreshPartial(options, fetch);
      if (refresh !== EXIT_OK) {
        exitCode = refresh;
      }
    }
  } catch (err) {
    // Erro inesperado fora do contrato do run.ts: isola com 'io'.
    await recordOutcome(ctx, lottery, {
      plan,
      persisted,
      circuit: refs.circuit,
      exitCode: -1,
      errorClass: 'io',
      attemptStart,
      beforeContest: before.lastContest,
    });
    log('ingest.attempt', {
      lottery,
      exitCode: -1,
      errorClass: 'io',
      error: String(err).slice(0, 200),
    });
    return 'failed';
  }

  // 3) Desfecho + status (windowAttempts: sucesso SEM novidade ZERA —
  // revisão da A3; falha na janela incrementa).
  const attemptEnd = ctx.now();
  const after = exitCode === EXIT_OK ? lastDrawOf(ctx.dataDir, lottery) : null;
  const hadNovelty = after !== null && after.lastContest > before.lastContest;

  let errorClass: IngestErrorClass | null;
  if (exitCode === EXIT_OK) {
    errorClass = null;
  } else if (exitCode === EXIT_LOCK_BUSY) {
    errorClass = 'lock';
  } else if (exitCode === EXIT_PAYLOAD_REJECTED) {
    errorClass = 'payload-rejected';
  } else if (exitCode === EXIT_SNAPSHOT_CORRUPT) {
    errorClass = events.some((e) => e.event === 'ingest.gap_too_large')
      ? 'gap-too-large'
      : 'consistency';
  } else {
    errorClass = 'network'; // EXIT_ALL_SOURCES_FAILED (todas as fontes)
  }
  if (errorClass === 'network' && allHostsBlocked(refs.circuit, attemptEnd)) {
    errorClass = 'blocked'; // nada restou na cadeia: anti-bot/indisponibilidade total
  }

  if (errorClass === 'lock') {
    // Lock ocupado: PULA sem regravar o status — quem detém o lock publica
    // o seu (docs/17 §3.1 A5; D23: um escritor por modalidade).
    log('ingest.attempt', {
      lottery,
      phase: plan.phase,
      exitCode,
      errorClass: 'lock',
      note: 'status não regravado: lock ocupado',
    });
    return 'lock';
  }

  const status = await recordOutcome(ctx, lottery, {
    plan,
    persisted,
    circuit: refs.circuit,
    exitCode,
    errorClass,
    attemptStart,
    attemptEnd,
    beforeContest: before.lastContest,
    hadNovelty,
    afterContest: after?.lastContest ?? before.lastContest,
    ranRefresh: plan.phase === 'partial',
    retryAfterAt: refs.retryAfterAt,
  });
  log('ingest.attempt', {
    lottery,
    phase: status.phase,
    action: plan.action,
    exitCode,
    errorClass,
    newContest: hadNovelty ? status.lastContest : undefined,
    nextAttemptAt: status.nextAttemptAt,
  });
  return exitCode === EXIT_OK ? 'ok' : 'failed';
}

interface OutcomeInput {
  plan: ReturnType<typeof planNext>;
  persisted: IngestStatus;
  circuit: CircuitMap;
  exitCode: number;
  errorClass: IngestErrorClass | null;
  attemptStart: Date;
  attemptEnd?: Date;
  beforeContest: number;
  hadNovelty?: boolean;
  afterContest?: number;
  ranRefresh?: boolean;
  /** 429 visto nesta tentativa (revisão adm-eng). */
  retryAfterAt?: string;
}

/**
 * Monta o status pós-tentativa (saúde por falhas consecutivas: ok /
 * retrying ≤ 2 / failing; blocked quando o circuito fechou tudo) e grava
 * SEMPRE dentro do `withLock` da modalidade (D23; revisão adm-eng). Recalca
 * o plano com o status novo para obter `nextAttemptAt`/`phase`.
 */
async function recordOutcome(
  ctx: AttemptContext,
  lottery: LotteryId,
  input: OutcomeInput,
): Promise<IngestStatus> {
  const attemptEnd = input.attemptEnd ?? ctx.now();
  const exitOk = input.exitCode === EXIT_OK;
  const failures = exitOk ? 0 : (input.persisted.consecutiveFailures ?? 0) + 1;
  const inWindow = input.plan.phase === 'window';
  // Revisão A3: sucesso (com ou sem novidade) ZERA windowAttempts (falhas
  // consecutivas na janela); falha na janela incrementa.
  const windowAttempts = exitOk
    ? 0
    : inWindow
      ? (input.persisted.windowAttempts ?? 0) + 1
      : (input.persisted.windowAttempts ?? 0);
  const health =
    input.errorClass === 'blocked'
      ? ('blocked' as const)
      : failures === 0
        ? ('ok' as const)
        : failures <= 2
          ? ('retrying' as const)
          : ('failing' as const);

  // Último Draw REAL pós-tentativa (novidade muda a agenda de planNext).
  let lastDraw: Draw | null = null;
  try {
    const existing = readExisting(ctx.dataDir, lottery);
    lastDraw =
      existing.draws.length > 0 ? (existing.draws[existing.draws.length - 1] as Draw) : null;
  } catch {
    lastDraw = null; // corrupto: o planejador cai no bootstrap; já registramos acima
  }

  const updated = {
    ...input.persisted,
    lastAttemptAt: input.attemptStart.toISOString(),
    lastSuccessAt: exitOk ? attemptEnd.toISOString() : input.persisted.lastSuccessAt,
    lastNewContestAt:
      input.hadNovelty === true ? attemptEnd.toISOString() : input.persisted.lastNewContestAt,
    lastContest:
      input.hadNovelty === true ? (input.afterContest ?? 0) : input.persisted.lastContest,
    phase: input.plan.phase,
    health,
    errorClass: input.errorClass,
    consecutiveFailures: failures,
    windowAttempts,
    lastDailyCheckAt:
      input.plan.action === 'daily-check'
        ? attemptEnd.toISOString()
        : input.persisted.lastDailyCheckAt,
    lastPartialRefreshAt:
      input.ranRefresh === true ? attemptEnd.toISOString() : input.persisted.lastPartialRefreshAt,
    retryAfterAt: input.retryAfterAt ?? input.persisted.retryAfterAt,
    circuit: input.circuit,
    updatedAt: attemptEnd.toISOString(),
  };
  const finalPlan = planNext(lastDraw, updated, attemptEnd, { rng: ctx.rng });
  updated.nextAttemptAt = finalPlan.dueAt;
  updated.phase = finalPlan.phase;

  await writeStatusUnderLock(ctx, lottery, updated);
  return updated;
}

/** writeStatus NÃO verifica lock: SEMPRE dentro do withLock (revisão adm-eng). */
async function writeStatusUnderLock(
  ctx: AttemptContext,
  lottery: LotteryId,
  status: IngestStatus,
): Promise<void> {
  try {
    await withLock(ctx.dataDir, lottery, 'status', async () => {
      writeStatus(ctx.dataDir, lottery, status);
    });
  } catch (err) {
    if (err instanceof LockBusyError) {
      // Outro escritor tomou o lock entre a tentativa e a gravação do
      // status: a tentativa vale, mas o status fica para o detentor do
      // lock (D23: um escritor por modalidade). Não é falha da tentativa.
      ctx.log('ingest.attempt', {
        lottery,
        errorClass: 'lock',
        note: 'status não gravado: lock ocupado na gravação do status',
      });
      return;
    }
    throw err;
  }
}

/**
 * UMA passada pelas modalidades, isoladas entre si (erro em uma NÃO impede
 * as outras). Logs: `ingest.tick` por modalidade e `ingest.summary` no fim.
 * Código de saída: 0 (algo ok ou nada vencido), 2 (todas as tentativas
 * falharam), 5 (só lock ocupado).
 */
export async function tickOnce(options: TickOptions): Promise<TickSummary> {
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? defaultSleep;
  const rng = options.rng ?? Math.random;
  const log = options.log ?? createLogger();
  const limiter = new GlobalRateLimiter(now, sleep, options.spacingMs ?? TICK_SPACING_MS);
  const ctx: AttemptContext = {
    dataDir: options.dataDir,
    now,
    rng,
    fetchFn: options.fetchFn ?? defaultFetch,
    limiter,
    log,
    spacingMs: options.spacingMs ?? TICK_SPACING_MS,
    catchUpGapLimit: options.catchUpGapLimit,
    dryRun: options.dryRun ?? false,
  };

  const startMs = now().getTime();
  log('ingest.tick', { lotteries: options.lotteries, phase: 'tick-start' });
  let ok = 0;
  let failed = 0;
  let lock = 0;
  let notDue = 0;
  for (const lottery of options.lotteries) {
    try {
      const outcome = await attemptModality(ctx, lottery);
      if (outcome === 'ok') {
        ok += 1;
      } else if (outcome === 'failed') {
        failed += 1;
      } else if (outcome === 'lock') {
        lock += 1;
      } else {
        notDue += 1;
      }
    } catch (err) {
      // Isolamento (docs/17 §2.3): a falha de uma modalidade não trava as
      // demais; o log carrega a classe, nunca o stack inteiro.
      failed += 1;
      log('ingest.attempt', {
        lottery,
        exitCode: -1,
        errorClass: 'io',
        error: String(err).slice(0, 200),
      });
    }
  }
  const summary: TickSummary = {
    lotteries: options.lotteries,
    attempted: ok + failed + lock,
    ok,
    failed,
    lock,
    notDue,
    durationMs: now().getTime() - startMs,
  };
  log('ingest.summary', {
    attempted: summary.attempted,
    ok: summary.ok,
    failed: summary.failed,
    lock: summary.lock,
    notDue: summary.notDue,
    durationMs: summary.durationMs,
    lotteryCount: summary.lotteries.length,
  });
  return summary;
}

/**
 * Próxima acordada do daemon: o MENOR `nextAttemptAt` persistido (backoff,
 * circuito e catch-up sobrevivem entre ticks — docs/17 §2.1). `null` =
 * alguma modalidade sem status → tick imediato.
 */
function nextWakeMs(options: TickOptions): number | null {
  const nowMs = (options.now ?? (() => new Date()))().getTime();
  let wake: number | null = null;
  for (const lottery of options.lotteries) {
    const status = readStatus(options.dataDir, lottery);
    const at = status?.nextAttemptAt ? Date.parse(status.nextAttemptAt) : NaN;
    if (Number.isNaN(at) || at <= nowMs) {
      return 0; // algo já venceu: tick imediato
    }
    wake = wake === null ? at : Math.min(wake, at);
  }
  return wake === null ? null : wake - nowMs;
}

export interface DaemonHooks {
  /**
   * SOMENTE TESTES: assina o pedido de parada (injeção do SIGTERM/SIGINT).
   * Produção: `process.on('SIGTERM'|'SIGINT')`.
   */
  onSignal?: (requestStop: () => void) => void;
}

/**
 * `daemon`: laço de longa duração (docs/17 §2.1, D52). Encerramento LIMPO
 * (SIGTERM/SIGINT): a passada EM CURSO termina por completo (a requisição
 * é concluída e os locks são liberados pelo `finally` do `withLock`), os
 * sinais são desregistrados e o processo sai com 0.
 */
export async function runDaemon(options: TickOptions, hooks: DaemonHooks = {}): Promise<number> {
  const log = options.log ?? createLogger();
  let stopping = false;
  // Sono INTERROMPÍVEL (revisão adm-eng): o SIGTERM acorda o daemon na hora
  // (Docker manda SIGKILL após o grace period; padrão 10 s), sem esperar a
  // fatia de até 60 s. Só o sono padrão tem timer a limpar; o injetado
  // (testes) é apenas disputado com o pedido de parada.
  let wakeUp: (() => void) | null = null;
  const requestStop = (): void => {
    stopping = true;
    wakeUp?.();
  };
  const sleepInterruptible = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const done = (): void => {
        if (timer !== null) {
          clearTimeout(timer);
        }
        wakeUp = null;
        resolve();
      };
      wakeUp = done;
      if (options.sleep) {
        void options.sleep(ms).then(done);
      } else {
        timer = setTimeout(done, ms);
      }
    });
  let unsubscribe: (() => void) | null = null;
  if (hooks.onSignal) {
    hooks.onSignal(requestStop);
  } else {
    process.on('SIGTERM', requestStop);
    process.on('SIGINT', requestStop);
    unsubscribe = () => {
      process.off('SIGTERM', requestStop);
      process.off('SIGINT', requestStop);
    };
  }
  log('ingest.tick', { daemon: 'started', lotteries: options.lotteries });
  try {
    while (!stopping) {
      await tickOnce({ ...options, log });
      if (stopping) {
        break;
      }
      let wait = Math.max(nextWakeMs(options) ?? DAEMON_MAX_SLEEP_MS, DAEMON_MIN_SLEEP_MS);
      while (!stopping && wait > 0) {
        const slice = Math.min(wait, DAEMON_MAX_SLEEP_MS);
        await sleepInterruptible(slice);
        wait -= slice;
      }
    }
  } finally {
    unsubscribe?.();
  }
  log('ingest.tick', { daemon: 'stopped', clean: true });
  return EXIT_OK;
}

/**
 * Entrada PRODUÇÃO do `tick --all` (a CLI chama isto): roda UMA passada e
 * traduz o resumo para os códigos do contrato (docs/09 §4.5): 0 (algo ok ou
 * nada vencido), 2 (todas as tentativas falharam), 5 (só lock ocupado).
 */
export async function runTick(options: TickOptions): Promise<number> {
  const summary = await tickOnce(options);
  if (summary.attempted === 0 || summary.ok > 0) {
    return EXIT_OK;
  }
  if (summary.failed === 0 && summary.lock > 0) {
    return EXIT_LOCK_BUSY;
  }
  return EXIT_ALL_SOURCES_FAILED;
}
