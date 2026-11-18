/**
 * Implementação dos comandos da CLI de ingestão (docs/09 §4.2/§4.4/§4.5).
 * A fonte de rede é INJETÁVEL para os testes com servidor local (nunca por
 * env); em produção `createDefaultClient` usa a cadeia D26:
 * caixaPrimary → caixaSecondary → communityGuidi → communityLoteriasApi.
 *
 * Datas de sorteio NUNCA são inventadas: sem fonte válida, o comando sai com
 * código 2 sem gravar (D10/D28). Backfill IMPLEMENTADO mas NÃO EXECUTADO sem
 * liberação do manager (D30). `unlock` é comando EXPLÍCITO de operador para
 * lock órfão (reauditoria N1: a recuperação automática foi eliminada).
 */

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { hostname } from 'node:os';
import { ConsistencyError } from '../../lotteries/core/adapt-common';
import { getById } from '../../lotteries/core/registry';
import {
  forceRemoveLockWithToken,
  isProcessAlive,
  lockAgeSeconds,
  lockIsOurs,
  readExisting,
  readLockLease,
  withLock,
  mergeDraws,
  writeSnapshot,
  LockBusyError,
  SnapshotCorruptError,
  type ExistingSnapshot,
} from '../repository/store';

/** Lock perdido durante a execução (docs/13 ALTO-2): aborta sem gravar. */
export class LockLostError extends Error {}
import type { FetchResult } from '../sources/http';
import { fetchSourceJson } from '../sources/http';
import { ALLOWED_SOURCES, type SourceId } from '../sources/hosts';
import { allHostsUnavailable, createFetchGuard, guardFetch, type FetchGuard } from './net';

export const EXIT_OK = 0;
export const EXIT_ALL_SOURCES_FAILED = 2;
export const EXIT_PAYLOAD_REJECTED = 3;
export const EXIT_SNAPSHOT_CORRUPT = 4;
export const EXIT_LOCK_BUSY = 5;
export const EXIT_USAGE = 64;

export interface CliOptions {
  dataDir: string;
  lottery: LotteryId;
  dryRun: boolean;
  nowIso?: string; // só em teste (flag --now)
  /** SOMENTE TESTES: fontes/base injetadas para o servidor local (nunca env). */
  sources?: SourceId[];
  sourceBases?: SourceBases;
  /**
   * SOMENTE TESTES: relógio/espera/espaçamento do guardião de rede (net.ts)
   * — a suíte avança o relógio falso na espera e mede o espaçamento sem
   * atraso real. Produção: relógio real, espera real, 1 req/5 s (regra 7).
   */
  clock?: {
    now: () => Date;
    sleep: (ms: number) => Promise<void>;
    spacingMs?: number;
  };
  /**
   * SOMENTE WORKER (tick/daemon, A5): guarda JÁ criado (fila global do tick
   * + circuito do status) — os comandos da run* NÃO re-embrulham o fetch.
   */
  guard?: FetchGuard;
  /** SOMENTE TESTES: limite de atraso (gap) do catch-up. Padrão 50 (docs/17 §2.2). */
  catchUpGapLimit?: number;
  /**
   * SOMENTE TESTES / tick (A5): logger injetável para coletar eventos
   * (`ingest.gap_too_large` etc.) sem depender do stdout do processo.
   */
  log?: IngestLog;
}

/** Espaçamento entre GETs (regra 7 da equipe; D30/D54): 1 req/5 s, global. */
export const CATCH_UP_SPACING_MS = 5_000;
/** Limite de atraso do catch-up (docs/17 §2.2): acima disso, gap-too-large. */
export const CATCH_UP_GAP_LIMIT = 50;

export type FetchFn = (url: string) => Promise<FetchResult>;

/** Cliente padrão: HTTPS 443 na allowlist fixa, SSRF-safe (docs/09 §4.3). */
export const defaultFetch: FetchFn = (url) => fetchSourceJson(url);

/**
 * Guardião da execução (net.ts, achado MEDIO do auditor-seg): espaçamento
 * global 1 req/5 s entre QUAISQUER GETs (inclusive entre fontes da cadeia)
 * e circuito por host com 403/captcha → blocked. Produção usa relógio e
 * espera reais; testes injetam via `options.clock`; o tick injeta o guarda
 * pronto via `options.guard` (fila global compartilhada, sem re-embrulho).
 */
function ensureGuard(options: CliOptions, lottery: LotteryId, log: IngestLog): FetchGuard {
  return (
    options.guard ??
    createFetchGuard({
      now: options.clock?.now,
      sleep: options.clock?.sleep,
      spacingMs: options.clock?.spacingMs,
      log,
      lottery,
    })
  );
}

/**
 * Fetch EFETIVO de uma execução: o `fetchFn` do chamador (injeção de teste
 * ou default) embrulhado pelo guarda — a menos que o guard tenha vindo do
 * tick, caso em que o `fetchFn` JÁ é o guardFetch do tick (sem re-embrulho).
 */
function effectiveFetch(options: CliOptions, guard: FetchGuard, fetchFn: FetchFn): FetchFn {
  if (options.guard) {
    return fetchFn; // já embrulhado pelo guardFetch do tick (fila única)
  }
  return guardFetch(guard, fetchFn);
}

/** URL por fonte (docs/09 §4.3): montada só com constantes + número inteiro. */
export type SourceBases = Partial<Record<SourceId, string>>;

/**
 * Caminho de "último concurso" por fonte (docs/01 §1/§3.1; corrigido em
 * 17/11/2026 após sonda real: a CAIXA responde o último em `/api/<id>`;
 * a guidi exige `/loteria/<id>/ultimo` (sem o sufixo devolve corpo vazio) e a
 * loteriascaixa exige `/api/<id>/latest` (sem o sufixo devolve o HISTÓRICO
 * COMPLETO, ~3,5 MB, que estoura o limite de 1 MB). Todos os caminhos já
 * estão na allowlist fixa de cada fonte — nada novo é liberado.
 */
const LATEST_PATH_SUFFIX: Readonly<Record<SourceId, string>> = Object.freeze({
  caixaPrimary: '',
  caixaSecondary: '',
  communityGuidi: '/ultimo',
  communityLoteriasApi: '/latest',
});

export function buildSourceUrl(
  source: SourceId,
  lottery: LotteryId,
  contest: number | null,
  bases: SourceBases = {},
): string {
  const base = bases[source] ?? ALLOWED_SOURCES[source];
  const suffix = contest === null ? LATEST_PATH_SUFFIX[source] : `/${contest}`;
  return `${base}/${lottery}${suffix}`;
}

/** Adaptador por fonte e modalidade via registry (D32; espelho loteriascaixa tem formato próprio). */
function adaptFor(
  lottery: LotteryId,
  source: SourceId,
  body: string,
  url: string,
  fetchedAt: string,
  sha256: string,
): Draw {
  const lotteryModule = getById(lottery);
  if (!lotteryModule?.adapt || !lotteryModule.adaptCommunity) {
    throw new ConsistencyError(`modalidade sem adapter registrado: ${lottery}`);
  }
  const raw = JSON.parse(body) as unknown;
  if (source === 'communityLoteriasApi') {
    return lotteryModule.adaptCommunity(
      raw,
      {
        kind: 'fallback-comunitario',
        url,
        fetchedAt,
        verifiedOfficial: false,
        sha256,
      },
      { nowIso: fetchedAt },
    );
  }
  return lotteryModule.adapt(
    raw,
    source === 'caixaPrimary' || source === 'caixaSecondary'
      ? { kind: 'caixa-oficial', url, fetchedAt, verifiedOfficial: true, sha256 }
      : { kind: 'fallback-comunitario', url, fetchedAt, verifiedOfficial: false, sha256 },
    { nowIso: fetchedAt },
  );
}

/** Ordem de fontes (D26): oficial primeiro, guidi antes do Heroku. */
const SOURCE_ORDER: SourceId[] = [
  'caixaPrimary',
  'caixaSecondary',
  'communityGuidi',
  'communityLoteriasApi',
];

/** Fontes da execução (produção = D26; testes injetam via CliOptions). */
function chain(options: CliOptions): SourceId[] {
  return options.sources ?? SOURCE_ORDER;
}

/** Bases das fontes da execução (produção = ALLOWED_SOURCES fixo). */
function chainBases(options: CliOptions): SourceBases {
  return options.sourceBases ?? {};
}

export type IngestLog = (event: string, fields?: Record<string, unknown>) => void;

/**
 * Logger JSON (uma linha por evento no stdout). `options.log` (SOMENTE
 * TESTES / tick da A5) injeta um coletor; o padrão escreve no stdout.
 */
export function createLogger(options?: Pick<CliOptions, 'log'>): IngestLog {
  if (options?.log) {
    return options.log;
  }
  const log: IngestLog = (event, fields = {}) => {
    process.stdout.write(
      `${JSON.stringify({ ts: new Date().toISOString(), level: 'info', event, ...fields })}\n`,
    );
  };
  return log;
}

interface FetchChainOutcome {
  draw: Draw | null;
  bytes: number;
  url: string | null;
  source: SourceId | null;
  fetchedAt: string;
  sha256: string;
  /** payload rejeitado por schema/consistência (código 3; falha fechada). */
  rejected: boolean;
  /** D69: execução inteira parada por anti-bot (403/captcha) nesta busca. */
  antiBot: boolean;
}

/** Percorre a cadeia de fontes; HTTP 500/4xx = tenta a próxima. O guarda
 * (net.ts) espaça CADA GET em ≥ 5 s (inclusive entre fontes) e, com
 * 403/captcha, PARA A EXECUÇÃO INTEIRA (D69: primeiro sinal de anti-bot —
 * nenhuma outra fonte nem concurso é tentado; regra 7). */
async function fetchContest(
  guard: FetchGuard,
  fetchFn: FetchFn,
  lottery: LotteryId,
  contest: number | null,
  log: IngestLog,
  sources: SourceId[],
  bases: SourceBases,
  /** Concurso de retomada da execução (p/ o log D69; ex.: lastSaved + 1). */
  resumeContest: number | null = null,
): Promise<FetchChainOutcome> {
  for (const source of sources) {
    const url = buildSourceUrl(source, lottery, contest, bases);
    let body = '';
    let status = 0;
    let sha256 = '';
    try {
      const result = await fetchFn(url);
      body = result.body;
      status = result.status;
      sha256 = result.sha256;
    } catch (err) {
      log('ingest.source_failed', { lottery, source, url, error: String(err).slice(0, 200) });
      continue;
    }
    if (status >= 400) {
      log('ingest.source_failed', { lottery, source, url, httpStatus: status });
      // D69 (parada global em anti-bot): 403/captcha em QUALQUER fonte para
      // a execução — nenhuma outra fonte nem concurso é tentado.
      if (guard.antiBotHit !== undefined) {
        log('ingest.anti_bot_stop', {
          lottery,
          contest,
          host: guard.antiBotHit,
          resumeContest,
          note: 'regra 7: parada global; retome a partir de resumeContest em outra execução',
        });
        return {
          draw: null,
          bytes: 0,
          url,
          source,
          fetchedAt: new Date().toISOString(),
          sha256,
          rejected: false,
          antiBot: true,
        };
      }
      continue; // HTTP 500 = "indisponível": próxima fonte (docs/09 §4.3)
    }
    const fetchedAt = new Date().toISOString();
    try {
      const draw = adaptFor(lottery, source, body, url, fetchedAt, sha256);
      log('ingest.fetched', {
        lottery,
        contest: draw.contest,
        source,
        bytes: body.length,
      });
      return {
        draw,
        bytes: body.length,
        url,
        source,
        fetchedAt,
        sha256,
        rejected: false,
        antiBot: false,
      };
    } catch (err) {
      if (err instanceof ConsistencyError) {
        log('ingest.payload_rejected', {
          lottery,
          source,
          url,
          error: String(err.message).slice(0, 200),
        });
        // Payload rejeitado: NÃO tenta outra fonte para o mesmo concurso
        // (falha fechada; divergência real precisa de alerta humano).
        return {
          draw: null,
          bytes: 0,
          url,
          source,
          fetchedAt,
          sha256,
          rejected: true,
          antiBot: false,
        };
      }
      // JSON inválido: tenta a próxima fonte (resposta não-JSON = fonte quebrada).
      log('ingest.source_failed', { lottery, source, url, error: String(err).slice(0, 160) });
      continue;
    }
  }
  if (allHostsUnavailable(guard.circuit, guard.now())) {
    // Todas as fontes indisponíveis (5 falhas de rede/5xx abre por 15 min;
    // 403/captcha JÁ parou a execução antes, via D69): nada a tentar.
    log('ingest.all_sources_blocked', { lottery, contest });
  }
  return {
    draw: null,
    bytes: 0,
    url: null,
    source: null,
    fetchedAt: new Date().toISOString(),
    sha256: '',
    rejected: false,
    antiBot: false,
  };
}

interface PersistOutcome {
  exitCode: number;
  lastFetchedAt: string;
}

/** Grava sob lock, respeitando --dry-run. */
async function persist(
  options: CliOptions,
  log: IngestLog,
  incoming: Draw[],
): Promise<PersistOutcome> {
  let lastFetchedAt = '';
  try {
    await withLock(options.dataDir, options.lottery, 'persist', async (token) => {
      const existing = readExisting(options.dataDir, options.lottery);
      const merged = mergeDraws(existing.draws, incoming);
      if (merged.officialChanged) {
        log('ingest.official_changed', {
          lottery: options.lottery,
          contests: merged.changedContests,
        });
        lastFetchedAt = existing.meta?.lastFetchedAt ?? '';
        return;
      }
      lastFetchedAt =
        incoming.length > 0
          ? (incoming[incoming.length - 1] as Draw).source.fetchedAt
          : (existing.meta?.lastFetchedAt ?? '');
      if (options.dryRun) {
        log('ingest.dry_run', {
          lottery: options.lottery,
          added: merged.added,
          updated: merged.updated,
          total: merged.draws.length,
        });
        return;
      }
      // N1 (docs/13, reavaliação): os insumos do manifesto são computados
      // ANTES da checagem de posse, que fica como ÚLTIMO passo antes da
      // escrita — a janela entre checar e gravar fica mínima; a recuperação
      // exclusiva do lock (store.ts) é quem fecha a janela em si.
      const partial = merged.draws.filter((d) => d.status === 'parcial').map((d) => d.contest);
      const unverified = merged.draws
        .filter((d) => !d.source.verifiedOfficial)
        .map((d) => d.contest);
      // ALTO-2 (reavaliação N1): o token no arquivo ainda é o NOSSO antes de
      // gravar — lock perdido/roubado aborta SEM escrever (LockLostError).
      if (!lockIsOurs(options.dataDir, options.lottery, token)) {
        throw new LockLostError(`lock de ${options.lottery} perdido antes de gravar (persist)`);
      }
      writeSnapshot(options.dataDir, options.lottery, merged.draws, {
        lastFetchedAt,
        checkedAt: new Date().toISOString(),
        partialContests: partial,
        unverifiedContests: unverified,
        command: 'ingest',
      });
      log('ingest.written', {
        lottery: options.lottery,
        total: merged.draws.length,
        added: merged.added,
        updated: merged.updated,
      });
    });
    return { exitCode: EXIT_OK, lastFetchedAt };
  } catch (err) {
    if (err instanceof SnapshotCorruptError) {
      log('ingest.snapshot_corrupt', {
        lottery: options.lottery,
        error: String(err.message).slice(0, 200),
      });
      return { exitCode: EXIT_SNAPSHOT_CORRUPT, lastFetchedAt };
    }
    if (err instanceof LockBusyError) {
      log('ingest.lock_busy', { lottery: options.lottery });
      return { exitCode: EXIT_LOCK_BUSY, lastFetchedAt };
    }
    if (err instanceof LockLostError) {
      log('ingest.lock_lost', {
        lottery: options.lottery,
        error: String(err.message).slice(0, 200),
      });
      return { exitCode: EXIT_LOCK_BUSY, lastFetchedAt };
    }
    throw err;
  }
}

/** `latest`: busca o último; se maior que o salvo, busca os que faltam (≤20/exec). */
/** Lê o snapshot existente; corrompido → log + `null` (código 4 na chamada). */
function readExistingSafe(options: CliOptions, log: IngestLog): ExistingSnapshot | null {
  try {
    return readExisting(options.dataDir, options.lottery);
  } catch (err) {
    if (err instanceof SnapshotCorruptError) {
      log('ingest.snapshot_corrupt', {
        lottery: options.lottery,
        error: String(err.message).slice(0, 200),
      });
      return null;
    }
    throw err;
  }
}

export async function runLatest(
  options: CliOptions,
  fetchFn: FetchFn = defaultFetch,
): Promise<number> {
  const log = createLogger(options);
  const guard = ensureGuard(options, options.lottery, log);
  const fetch = effectiveFetch(options, guard, fetchFn);
  const existing = readExistingSafe(options, log);
  if (existing === null) {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_SNAPSHOT_CORRUPT,
    });
    return EXIT_SNAPSHOT_CORRUPT;
  }
  const lastSaved =
    existing.draws.length > 0 ? (existing.draws[existing.draws.length - 1] as Draw).contest : 0;

  const latest = await fetchContest(
    guard,
    fetch,
    options.lottery,
    null,
    log,
    chain(options),
    chainBases(options),
    existing.draws.length === 0 ? null : lastSaved + 1,
  );
  if (latest.antiBot) {
    // D69: parada global em anti-bot — nada persistido, exit 2 (a execução
    // inteira parou no primeiro 403/captcha; o log `ingest.anti_bot_stop`
    // já saiu com o concurso de retomada).
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_ALL_SOURCES_FAILED,
    });
    return EXIT_ALL_SOURCES_FAILED;
  }
  if (!latest.draw) {
    const code = latest.rejected ? EXIT_PAYLOAD_REJECTED : EXIT_ALL_SOURCES_FAILED;
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: code,
    });
    return code;
  }
  const newest = latest.draw.contest;
  if (newest <= lastSaved) {
    log('ingest.nothing_new', { lottery: options.lottery, lastSaved, newest });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_OK,
    });
    return EXIT_OK;
  }

  // BOOTSTRAP (docs/17 §2.2): snapshot vazio (sem backfill, D36) → grava SÓ o
  // concurso mais novo (1 concurso, contíguo por definição). Corrige a
  // pendência "auto.no_snapshot → use backfill".
  if (existing.draws.length === 0) {
    log('ingest.bootstrap', {
      lottery: options.lottery,
      newest,
      note: 'snapshot vazio: bootstrap de 1 concurso (nao e backfill, D36 suspenso)',
    });
    const outcome = await persist(options, log, [latest.draw]);
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: outcome.exitCode,
    });
    return outcome.exitCode;
  }

  // CATCH-UP CONTÍGUO (C5, docs/17 §2.2): a partir de lastSaved + 1, SEM
  // pular para newest − 19 — o store recusaria a lacuna (D23). Até 20
  // concursos por execução; o restante fica para os ticks seguintes. Atraso
  // maior que o limite (padrão 50) para e reporta `gap-too-large` (aí cabe
  // ao manager liberar backfill, D36).
  const gapLimit = options.catchUpGapLimit ?? CATCH_UP_GAP_LIMIT;
  const gap = newest - lastSaved;
  if (gap > gapLimit) {
    log('ingest.gap_too_large', {
      lottery: options.lottery,
      lastSaved,
      newest,
      gap,
      limit: gapLimit,
      note: 'catch-up nao inicia: gerente liberar backfill (D36)',
    });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_SNAPSHOT_CORRUPT, // integridade do snapshot exige intervenção humana
    });
    return EXIT_SNAPSHOT_CORRUPT;
  }
  const from = lastSaved + 1;
  const to = Math.min(newest, from + 19); // ≤ 20 por execução
  const pending: Draw[] = [];
  for (let n = from; n <= to; n++) {
    // Espaçamento 1 req/5 s GLOBAL no guardFetch (net.ts): vale também
    // ENTRE fontes da cadeia do mesmo concurso (achado MEDIO do
    // auditor-seg) — nenhum delay extra aqui.
    const fetched = await fetchContest(
      guard,
      fetch,
      options.lottery,
      n,
      log,
      chain(options),
      chainBases(options),
      n, // concurso de retomada (D69)
    );
    if (fetched.antiBot) {
      // D69: para o catch-up no primeiro sinal. Os concursos buscados
      // ANTES do sinal (respostas válidas) são persistidos normalmente;
      // a partir da resposta anti-bot, nada. Exit 2.
      if (pending.length > 0) {
        await persist(options, log, pending);
      }
      log('ingest.summary', {
        added: 0,
        updated: 0,
        partial: 0,
        unverified: 0,
        durationMs: 0,
        exitCode: EXIT_ALL_SOURCES_FAILED,
      });
      return EXIT_ALL_SOURCES_FAILED;
    }
    if (!fetched.draw) {
      const code = fetched.rejected ? EXIT_PAYLOAD_REJECTED : EXIT_ALL_SOURCES_FAILED;
      log('ingest.summary', {
        added: 0,
        updated: 0,
        partial: 0,
        unverified: 0,
        durationMs: 0,
        exitCode: code,
      });
      return code;
    }
    pending.push(fetched.draw);
  }
  const outcome = await persist(options, log, pending);
  log('ingest.summary', {
    added: 0,
    updated: 0,
    partial: 0,
    unverified: 0,
    durationMs: 0,
    exitCode: outcome.exitCode,
  });
  return outcome.exitCode;
}

/** `contest --number=N`: um concurso específico, para correção pontual. */
export async function runContest(
  options: CliOptions,
  contest: number,
  fetchFn: FetchFn = defaultFetch,
): Promise<number> {
  const log = createLogger(options);
  const guard = ensureGuard(options, options.lottery, log);
  const fetch = effectiveFetch(options, guard, fetchFn);
  const fetched = await fetchContest(
    guard,
    fetch,
    options.lottery,
    contest,
    log,
    chain(options),
    chainBases(options),
    contest,
  );
  if (fetched.antiBot) {
    // D69: parada global em anti-bot → exit 2 (nada persistido).
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_ALL_SOURCES_FAILED,
    });
    return EXIT_ALL_SOURCES_FAILED;
  }
  if (!fetched.draw) {
    const code = fetched.rejected ? EXIT_PAYLOAD_REJECTED : EXIT_ALL_SOURCES_FAILED;
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: code,
    });
    return code;
  }
  const outcome = await persist(options, log, [fetched.draw]);
  log('ingest.summary', {
    added: 0,
    updated: 0,
    partial: 0,
    unverified: 0,
    durationMs: 0,
    exitCode: outcome.exitCode,
  });
  return outcome.exitCode;
}

/** `refresh-partial`: rebusca concursos `parcial` (≤3/exec). */
export async function runRefreshPartial(
  options: CliOptions,
  fetchFn: FetchFn = defaultFetch,
): Promise<number> {
  const log = createLogger(options);
  const guard = ensureGuard(options, options.lottery, log);
  const fetch = effectiveFetch(options, guard, fetchFn);
  const existing = readExistingSafe(options, log);
  if (existing === null) {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_SNAPSHOT_CORRUPT,
    });
    return EXIT_SNAPSHOT_CORRUPT;
  }
  const partials = existing.draws
    .filter((d: Draw) => d.status === 'parcial')
    .map((d: Draw) => d.contest)
    .slice(0, 3);
  if (partials.length === 0) {
    log('ingest.nothing_partial', { lottery: options.lottery });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_OK,
    });
    return EXIT_OK;
  }
  const incoming: Draw[] = [];
  for (const contest of partials) {
    const fetched = await fetchContest(
      guard,
      fetch,
      options.lottery,
      contest,
      log,
      chain(options),
      chainBases(options),
      contest,
    );
    if (fetched.antiBot) {
      // D69: parada global em anti-bot → exit 2 (nada persistido daqui em
      // diante; concursos buscados antes do sinal persistem).
      if (incoming.length > 0) {
        await persist(options, log, incoming);
      }
      log('ingest.summary', {
        added: 0,
        updated: 0,
        partial: partials.length,
        unverified: 0,
        durationMs: 0,
        exitCode: EXIT_ALL_SOURCES_FAILED,
      });
      return EXIT_ALL_SOURCES_FAILED;
    }
    if (fetched.draw) {
      incoming.push(fetched.draw);
    }
  }
  if (incoming.length === 0) {
    return EXIT_ALL_SOURCES_FAILED;
  }
  const outcome = await persist(options, log, incoming);
  log('ingest.summary', {
    added: 0,
    updated: 0,
    partial: partials.length,
    unverified: 0,
    durationMs: 0,
    exitCode: outcome.exitCode,
  });
  return outcome.exitCode;
}

/** `reconcile`: confere na CAIXA os não verificados (≤10/exec); oficial prevalece. */
export async function runReconcile(
  options: CliOptions,
  fetchFn: FetchFn = defaultFetch,
): Promise<number> {
  const log = createLogger(options);
  const guard = ensureGuard(options, options.lottery, log);
  const fetch = effectiveFetch(options, guard, fetchFn);
  const existing = readExistingSafe(options, log);
  if (existing === null) {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_SNAPSHOT_CORRUPT,
    });
    return EXIT_SNAPSHOT_CORRUPT;
  }
  const unverified = existing.draws
    .filter((d) => !d.source.verifiedOfficial)
    .map((d) => d.contest)
    .slice(0, 10);
  if (unverified.length === 0) {
    log('ingest.nothing_unverified', { lottery: options.lottery });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_OK,
    });
    return EXIT_OK;
  }
  let divergences = 0;
  const incoming: Draw[] = [];
  const lotteryModule = getById(options.lottery);
  if (!lotteryModule?.adapt) {
    return EXIT_USAGE;
  }
  for (const contest of unverified) {
    // reconcile usa SÓ fontes oficiais (docs/09 §4.2).
    let official: FetchChainOutcome | null = null;
    for (const source of ['caixaPrimary', 'caixaSecondary'] as SourceId[]) {
      if (guard.antiBotHit !== undefined) {
        // D69: parada global em anti-bot — para concursos e fontes.
        log('ingest.anti_bot_stop', {
          lottery: options.lottery,
          contest,
          host: guard.antiBotHit,
          resumeContest: contest,
          note: 'regra 7: reconcile interrompido; retome em outra execução',
        });
        break;
      }
      const url = buildSourceUrl(source, options.lottery, contest, chainBases(options));
      try {
        // O guardFetch espaça (1 req/5 s global) e, com 403/captcha, sinaliza
        // a parada global (D69) — mesmo no reconcile.
        const result = await fetch(url);
        const fetchedAt = new Date().toISOString();
        official = {
          draw: lotteryModule.adapt(
            JSON.parse(result.body) as unknown,
            {
              kind: 'caixa-oficial',
              url,
              fetchedAt,
              verifiedOfficial: true,
              sha256: result.sha256,
            },
            { nowIso: fetchedAt },
          ),
          bytes: result.body.length,
          url,
          source,
          fetchedAt,
          sha256: result.sha256,
          rejected: false,
          antiBot: false,
        };
        break;
      } catch (err) {
        log('ingest.source_failed', {
          lottery: options.lottery,
          source,
          url,
          error: String(err).slice(0, 160),
        });
      }
    }
    if (guard.antiBotHit !== undefined) {
      break; // D69: nenhum outro concurso é tentado na execução
    }
    if (!official || !official.draw) {
      continue;
    }
    const current = existing.draws.find((d) => d.contest === contest);
    if (current && !isSameNormalized(current, official.draw)) {
      divergences += 1;
      log('reconcile.divergence', { lottery: options.lottery, contest });
    }
    incoming.push(official.draw);
  }
  const outcome = await persist(options, log, incoming);
  log('reconcile.done', { lottery: options.lottery, checked: unverified.length, divergences });
  log('ingest.summary', {
    added: 0,
    updated: 0,
    partial: 0,
    unverified: unverified.length,
    durationMs: 0,
    exitCode: outcome.exitCode,
  });
  return outcome.exitCode;
}

/**
 * `unlock`: comando EXPLÍCITO de OPERADOR para lock órfão (docs/09 §4.2;
 * reauditoria N1 + veredito final: a recuperação automática foi ELIMINADA e o
 * caminho do operador também é à prova de corrida). Sem lock: código 0. Com
 * lock: mostra pid/host/idade/token de quem detém. Sem --force RECUSA
 * (código 64) sem tocar no arquivo — remoção nunca é automática. Com
 * `--force --expect-token=<token>`:
 * - dono com pid VIVO no MESMO host → RECUSA SEMPRE (código 64, sem
 *   exceção — finalize o processo; quiescência do cron é obrigatória, §4.4);
 * - token conferido no ARQUIVO MOVIDO (rename atômico para
 *   `lock.unlocking-<uuid>`): bate → remove; diverge → devolve sem
 *   sobrescrever e sai com código 5 (nada removido) — dois unlocks
 *   concorrentes: só um remove, nenhum apaga lease novo.
 */
export async function runUnlock(
  options: CliOptions,
  flags: { force?: boolean; expectToken?: string } = {},
): Promise<number> {
  const log = createLogger(options);
  const summary = (exitCode: number): void => {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode,
    });
  };
  const lease = readLockLease(options.dataDir, options.lottery);
  if (lease === null) {
    log('unlock.none', { lottery: options.lottery });
    summary(EXIT_OK);
    return EXIT_OK;
  }
  const ageSeconds = lockAgeSeconds(options.dataDir, options.lottery); // mtime = última renovação
  log('unlock.info', {
    lottery: options.lottery,
    pid: lease.pid,
    hostname: lease.hostname,
    command: lease.command,
    startedAt: lease.startedAt,
    renewedAt: lease.renewedAt,
    ageSeconds,
    token: lease.token, // o operador precisa dele para --expect-token
  });
  if (flags.force !== true) {
    log('unlock.refused', {
      lottery: options.lottery,
      reason: 'remoção nunca é automática: passe --force --expect-token=<token> para remover',
    });
    summary(EXIT_USAGE);
    return EXIT_USAGE;
  }
  if (typeof flags.expectToken !== 'string' || flags.expectToken.length === 0) {
    log('unlock.refused', {
      lottery: options.lottery,
      reason: '--expect-token=<token> é OBRIGATÓRIO com --force (conferência no arquivo movido)',
    });
    summary(EXIT_USAGE);
    return EXIT_USAGE;
  }
  if (lease.hostname === hostname() && isProcessAlive(lease.pid)) {
    // Veredito final: recusa SEMPRE, sem exceção — se o dono está vivo no
    // mesmo host, o caminho certo é finalizar o processo (com quiescência do
    // cron, docs/09 §4.4), nunca remover o lock por baixo dele.
    log('unlock.refused', {
      lottery: options.lottery,
      pid: lease.pid,
      reason: 'dono com pid VIVO no MESMO host: recusa sempre; finalize o processo',
    });
    summary(EXIT_USAGE);
    return EXIT_USAGE;
  }
  const result = await forceRemoveLockWithToken(
    options.dataDir,
    options.lottery,
    flags.expectToken,
  );
  if (result === 'token-changed') {
    log('unlock.refused', {
      lottery: options.lottery,
      reason: 'token DIVERGE do arquivo movido (lock trocado durante o unlock); nada foi removido',
    });
    summary(EXIT_LOCK_BUSY);
    return EXIT_LOCK_BUSY;
  }
  log(result === 'removed' ? 'unlock.removed' : 'unlock.none', {
    lottery: options.lottery,
    pid: lease.pid,
    hostname: lease.hostname,
    note: result === 'removed' ? undefined : 'lock já não existia (outro operador agiu antes)',
  });
  summary(EXIT_OK);
  return EXIT_OK;
}

/** `verify`: somente leitura — sha256, schema e consistência. */
export async function runVerify(options: CliOptions): Promise<number> {
  const log = createLogger(options);
  try {
    await withLock(options.dataDir, options.lottery, 'verify', async () => {
      const existing = readExisting(options.dataDir, options.lottery);
      log('verify.ok', { lottery: options.lottery, count: existing.draws.length });
    });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_OK,
    });
    return EXIT_OK;
  } catch (err) {
    if (err instanceof SnapshotCorruptError) {
      log('verify.failed', { lottery: options.lottery, error: String(err.message).slice(0, 200) });
      log('ingest.summary', {
        added: 0,
        updated: 0,
        partial: 0,
        unverified: 0,
        durationMs: 0,
        exitCode: EXIT_SNAPSHOT_CORRUPT,
      });
      return EXIT_SNAPSHOT_CORRUPT;
    }
    throw err;
  }
}

/**
 * `auto`: a cada 10 min — `latest` na janela do dia de `nextDrawDate`
 * (20:00–23:59, ou 11:00–14:00 aos domingos), catch-up se a janela for
 * perdida ou `nextDrawDate` estiver ausente (C4, docs/17 §2.2), bootstrap de
 * 1 concurso com snapshot vazio, e refresh/reconcile de pendências após a
 * janela. Antes da janela: nada e sai 0 (D17; o planejador da A3 assume o
 * calendário completo).
 */
export async function runAuto(
  options: CliOptions,
  fetchFn: FetchFn = defaultFetch,
): Promise<number> {
  const log = createLogger(options);
  // Um ÚNICO guarda para toda a execução (latest + refresh + reconcile):
  // a fila global e o circuito (403 → blocked) atravessam as seções.
  const guard = ensureGuard(options, options.lottery, log);
  const fetch = effectiveFetch(options, guard, fetchFn);
  const guardedOptions: CliOptions = { ...options, guard };
  const existing = readExistingSafe(options, log);
  if (existing === null) {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_SNAPSHOT_CORRUPT,
    });
    return EXIT_SNAPSHOT_CORRUPT;
  }
  const last =
    existing.draws.length > 0 ? (existing.draws[existing.draws.length - 1] as Draw) : null;
  const nowIso = options.nowIso ?? new Date().toISOString();
  const now = new Date(nowIso);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  const localDate = `${get('year')}-${get('month')}-${get('day')}`;
  const hourRaw = get('hour');
  const hour = hourRaw === '24' ? 0 : Number(hourRaw);
  const weekday = get('weekday') === 'Sun' ? 0 : 1;

  if (last && last.nextDrawDate !== undefined) {
    const inWindow =
      localDate === last.nextDrawDate &&
      ((hour >= 20 && hour <= 23) || (weekday === 0 && hour >= 11 && hour <= 13));
    if (inWindow) {
      return await runLatestThenRefreshReconcile(guardedOptions, fetch);
    }
    if (localDate > last.nextDrawDate) {
      // C4 (docs/17 §2.2): janela PERDIDA (worker fora do ar, fonte fora a
      // noite toda, resultado publicado após 23:59, sorteio adiado) →
      // CATCH-UP em vez de sair sem fazer nada; o concurso novo é achado
      // no dia seguinte. O planejador da A3 assume o ritmo (backoff).
      log('auto.catch_up', {
        lottery: options.lottery,
        reason: 'window_missed',
        localDate,
        nextDrawDate: last.nextDrawDate,
      });
      return await runLatest(guardedOptions, fetch);
    }
    // Antes da janela (ou no dia, antes das 20h/11h): nada (D17; a
    // verificação diária das 09:00 entra no planejador da A3).
    log('auto.out_of_window', {
      lottery: options.lottery,
      localDate,
      hour,
      nextDrawDate: last.nextDrawDate,
    });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_OK,
    });
    return EXIT_OK;
  } else if (last) {
    // C4: sem nextDrawDate no payload → CATCH-UP (não "saia sem fazer nada"):
    // `latest` acha o concurso novo mesmo sem agenda declarada.
    log('auto.catch_up', { lottery: options.lottery, reason: 'no_next_draw_date' });
    return await runLatest(guardedOptions, fetch);
  } else {
    // C4/bootstrap: snapshot vazio → bootstrap de 1 concurso (docs/17 §2.2;
    // NÃO é backfill, D36 suspenso — o catch-up contíguo cobre o histórico).
    log('auto.bootstrap', {
      lottery: options.lottery,
      note: 'snapshot vazio: bootstrap de 1 concurso (docs/17 §2.2)',
    });
    return await runLatest(guardedOptions, fetch);
  }
}

/** Caminho da janela: `latest` + refresh-partial + reconcile (como antes). */
async function runLatestThenRefreshReconcile(
  options: CliOptions,
  fetchFn: FetchFn,
): Promise<number> {
  let code = await runLatest(options, fetchFn);
  if (code === EXIT_OK) {
    code = await runRefreshPartial(options, fetchFn);
  }
  if (code === EXIT_OK) {
    code = await runReconcile(options, fetchFn);
  }
  return code;
}

/**
 * Teto do backfill POR EXECUÇÃO (janela do manager, 2026-11-18; D36):
 * no máximo 50 concursos por comando — o parâmetro antigo aceitava até
 * 100.000 e o 50 do lote era só o tamanho de gravação (achado do
 * auditor-seg). Injetável nos testes via chamada direta de `runBackfill`.
 */
export const BACKFILL_MAX_CONTESTS = 50;

/**
 * Persistência INCREMENTAL do backfill (achado real de 2026-11-18): grava a
 * cada `BACKFILL_PERSIST_EVERY` concursos (10) — uma rejeição no meio da
 * janela NÃO perde o que já foi validado (a captura da Lotomania 2990
 * perdeu 39 concursos porque o lote era de 50). Atômico e sob o lock
 * (D23); continua parando na rejeição (fail-closed).
 */
export const BACKFILL_PERSIST_EVERY = 10;

/**
 * `backfill --from-api --start=A --end=B`: carga inicial do histórico pela
 * API oficial (~1 req/5 s, em lotes de 50, D30). IMPLEMENTADO, mas NÃO
 * EXECUTAR sem liberação explícita do manager (a flag exige --from-api).
 * Teto por execução: `end − start + 1 ≤ BACKFILL_MAX_CONTESTS` (50) e
 * persistência incremental a cada `BACKFILL_PERSIST_EVERY` (10).
 */
export async function runBackfill(
  options: CliOptions,
  start: number,
  end: number,
  fetchFn: FetchFn = defaultFetch,
  spacingMs = 5000,
): Promise<number> {
  const log = createLogger(options);
  if (start < 1 || end < start || end - start + 1 > 100_000) {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_USAGE,
    });
    return EXIT_USAGE;
  }
  if (end - start + 1 > BACKFILL_MAX_CONTESTS) {
    // Teto N=50 por execução (janela do manager; D36): uso inválido → 64.
    log('backfill.range_too_large', {
      lottery: options.lottery,
      start,
      end,
      total: end - start + 1,
      limit: BACKFILL_MAX_CONTESTS,
      note: 'divida a janela em execuções de até 50 concursos (retomável; D36)',
    });
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode: EXIT_USAGE,
    });
    return EXIT_USAGE;
  }
  // LIMITAÇÃO CONHECIDA (2026-11-18; observação do manager no backfill real
  // da Lotomania): com snapshot NÃO vazio, a janela tem de ser ADJACENTE à
  // faixa existente (start = lastContest + 1 ou end = firstContest − 1) ou
  // estar contida nela — um lote que deixa lacuna até concursos mais novos
  // é recusado pelo store (D23: snapshot sem lacunas). Detecção ANTES de
  // qualquer GET, com mensagem clara (exit 64).
  try {
    const existing = readExisting(options.dataDir, options.lottery);
    const first = existing.draws[0]?.contest;
    const last = existing.draws[existing.draws.length - 1]?.contest;
    if (first !== undefined && last !== undefined) {
      const adjacenteOuContida = start <= last + 1 && end >= first - 1;
      if (!adjacenteOuContida) {
        log('backfill.janela_nao_adjacente', {
          lottery: options.lottery,
          start,
          end,
          snapshot: { firstContest: first, lastContest: last },
          note: 'backfill só em snapshot VAZIO ou com a janela ADJACENTE à faixa existente (start = lastContest+1, end = firstContest−1) ou contida nela; apagar o snapshot exige decisão do manager (D23)',
        });
        log('ingest.summary', {
          added: 0,
          updated: 0,
          partial: 0,
          unverified: 0,
          durationMs: 0,
          exitCode: EXIT_USAGE,
        });
        return EXIT_USAGE;
      }
    }
  } catch (err) {
    if (err instanceof SnapshotCorruptError) {
      // Snapshot corrompido: fail-closed (D23) antes de qualquer GET.
      log('ingest.snapshot_corrupt', {
        lottery: options.lottery,
        error: String(err.message).slice(0, 200),
      });
      log('ingest.summary', {
        added: 0,
        updated: 0,
        partial: 0,
        unverified: 0,
        durationMs: 0,
        exitCode: EXIT_SNAPSHOT_CORRUPT,
      });
      return EXIT_SNAPSHOT_CORRUPT;
    }
    throw err;
  }
  // LIMITAÇÃO CONHECIDA (2026-11-18; observação do manager no backfill real
  // da Lotomania): com snapshot NÃO vazio, a janela tem de ser ADJACENTE à
  // faixa existente (start = lastContest + 1 ou end = firstContest − 1) ou
  // estar contida nela — um lote que deixa lacuna até concursos mais novos
  // é recusado pelo store (D23: snapshot sem lacunas). A checagem fica
  // DENTRO do lock (sem corrida) e ANTES de qualquer GET, com mensagem
  // clara (exit 64).
  return await withLock(
    options.dataDir,
    options.lottery,
    'backfill',
    async (token) => {
      const existing = readExisting(options.dataDir, options.lottery);
      const first = existing.draws[0]?.contest;
      const last = existing.draws[existing.draws.length - 1]?.contest;
      if (first !== undefined && last !== undefined) {
        const adjacenteOuContida = start <= last + 1 && end >= first - 1;
        if (!adjacenteOuContida) {
          log('backfill.janela_nao_adjacente', {
            lottery: options.lottery,
            start,
            end,
            snapshot: { firstContest: first, lastContest: last },
            note: 'backfill só em snapshot VAZIO ou com a janela ADJACENTE à faixa existente (start = lastContest+1, end = firstContest−1) ou contida nela; apagar o snapshot exige decisão do manager (D23)',
          });
          return EXIT_USAGE;
        }
      }
      let draws = existing.draws;
      let batch: Draw[] = [];
      const guard = ensureGuard(options, options.lottery, log);
      const fetch = effectiveFetch(options, guard, fetchFn);
      for (let contest = start; contest <= end; contest++) {
        const existingContest = draws.find((d) => d.contest === contest);
        if (existingContest && existingContest.status === 'completo') {
          continue; // já temos completo: pulamos (idempotente)
        }
        const fetched = await fetchContest(
          guard,
          fetch,
          options.lottery,
          contest,
          log,
          chain(options),
          chainBases(options),
          contest,
        );
        if (fetched.antiBot) {
          // D69: parada global em anti-bot — o backfill para e fica
          // retomável a partir de `contest` (nada persistido da resposta).
          log('backfill.aborted', {
            lottery: options.lottery,
            contest,
            note: 'anti-bot (403/captcha): recomece em contest em outra execução (regra 7)',
          });
          throw new Error(`backfill interrompido por anti-bot em ${contest}`);
        }
        if (!fetched.draw) {
          log('backfill.aborted', {
            lottery: options.lottery,
            contest,
            note: 'recomece em contest (retomavel)',
          });
          throw new Error(`backfill interrompido em ${contest}`);
        }
        batch.push(fetched.draw);
        if (batch.length >= BACKFILL_PERSIST_EVERY) {
          // Persistência INCREMENTAL (achado 2990): cada lote pequeno é
          // gravado atômico e sob o lock; uma rejeição adiante não perde
          // o que já foi validado. ALTO-2: confere o token ANTES de cada
          // persist (seção crítica menor).
          if (!lockIsOurs(options.dataDir, options.lottery, token)) {
            throw new LockLostError(
              `lock de ${options.lottery} perdido durante o backfill (contest ${contest})`,
            );
          }
          const merged = mergeDraws(draws, batch);
          if (options.dryRun) {
            log('ingest.dry_run', { lottery: options.lottery, added: merged.added });
          } else {
            writeSnapshot(options.dataDir, options.lottery, merged.draws, {
              lastFetchedAt: (batch[batch.length - 1] as Draw).source.fetchedAt,
              checkedAt: new Date().toISOString(),
              partialContests: merged.draws
                .filter((d) => d.status === 'parcial')
                .map((d) => d.contest),
              unverifiedContests: merged.draws
                .filter((d) => !d.source.verifiedOfficial)
                .map((d) => d.contest),
              command: 'backfill',
            });
            log('backfill.parcial', {
              lottery: options.lottery,
              ate: contest,
              total: merged.draws.length,
            });
          }
          draws = merged.draws;
          batch = [];
        }
        await sleep(spacingMs); // ~1 req/5 s (D30)
      }
      if (batch.length > 0) {
        if (!lockIsOurs(options.dataDir, options.lottery, token)) {
          throw new LockLostError(
            `lock de ${options.lottery} perdido durante o backfill (lote final)`,
          );
        }
        const merged = mergeDraws(draws, batch);
        if (!options.dryRun) {
          writeSnapshot(options.dataDir, options.lottery, merged.draws, {
            lastFetchedAt: (batch[batch.length - 1] as Draw).source.fetchedAt,
            checkedAt: new Date().toISOString(),
            partialContests: merged.draws
              .filter((d) => d.status === 'parcial')
              .map((d) => d.contest),
            unverifiedContests: merged.draws
              .filter((d) => !d.source.verifiedOfficial)
              .map((d) => d.contest),
            command: 'backfill',
          });
        }
        draws = merged.draws;
      }
      log('backfill.done', { lottery: options.lottery, total: draws.length });
      return EXIT_OK;
    },
    { heartbeatMs: 60_000 }, // lease renovado durante o backfill longo (ALTO-2)
  ).then((exitCode) => {
    log('ingest.summary', {
      added: 0,
      updated: 0,
      partial: 0,
      unverified: 0,
      durationMs: 0,
      exitCode,
    });
    return exitCode;
  });
}

/** Igualdade normalizada (sem source) para o reconcile (P12). */
function isSameNormalized(a: Draw, b: Draw): boolean {
  const copyA: Draw = { ...a };
  const copyB: Draw = { ...b };
  delete (copyA as Partial<Draw>).source;
  delete (copyB as Partial<Draw>).source;
  return JSON.stringify(copyA) === JSON.stringify(copyB);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
