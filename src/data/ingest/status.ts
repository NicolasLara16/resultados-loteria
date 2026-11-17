/**
 * Status da ingestão por modalidade (docs/17 §2.4, D55; etapa A4).
 *
 * O worker (`tick`/`daemon`, A5) grava `DATA_DIR/<lottery>/status.json` de
 * forma ATÔMICA (tmp + rename) e SOB o lock da modalidade (D23 — escritor
 * único); o `DrawService.getStatus()` lê e valida por Zod, devolvendo
 * `undefined` quando o arquivo está ausente, corrompido ou inválido — um
 * status ruim NUNCA derruba a UI (docs/17 §2.4).
 *
 * Sem mensagem crua, sem URL com dados e sem stack trace: só classes de
 * erro (docs/17 §2.4). Reusa os tipos do planejador (A3, schedule.ts).
 *
 * Alcançável pela CLI: imports relativos, sem `@/`, sem `server-only`
 * (docs/09 §2.1; D26).
 */

import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import type { LotteryId } from '../../lotteries/core/types';
import { type CircuitMap, type HostCircuit, type IngestPhase } from './schedule';

export const INGEST_STATUS_SCHEMA_VERSION = 1 as const;

/** Fases do planejador (docs/17 §2.2; mesmo conjunto de schedule.ts). */
const PhaseSchema = z.enum([
  'bootstrap',
  'idle',
  'window',
  'catch-up',
  'partial',
]) satisfies z.ZodType<IngestPhase>;

/** Saúde da ingestão (docs/17 §2.4). */
export const HealthSchema = z.enum(['ok', 'retrying', 'failing', 'blocked']);
export type IngestHealth = z.infer<typeof HealthSchema>;

/** Classes de erro do status (docs/17 §2.4) — nunca mensagem crua. */
export const ErrorClassSchema = z.enum([
  'network',
  'timeout',
  'http-5xx',
  'http-4xx',
  'blocked',
  'payload-rejected',
  'consistency',
  'lock',
  'gap-too-large',
  'io',
]);
export type IngestErrorClass = z.infer<typeof ErrorClassSchema>;

/** Circuito por host: mesmos campos do planejador (schedule.ts), com Zod. */
export const HostCircuitSchema = z.object({
  failures: z.number().int().min(0),
  state: z.enum(['closed', 'open', 'half-open', 'blocked']),
  openUntil: z.string().nullable(),
}) satisfies z.ZodType<HostCircuit>;

export const CircuitSchema = z.record(
  z.string(),
  HostCircuitSchema,
) satisfies z.ZodType<CircuitMap>;

/** Data/hora ISO (com fuso), como nos carimbos do snapshot (docs/09 §0). */
const IsoDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

const NullableIso = IsoDateTime.nullable();

/**
 * Schema de `status.json` (docs/17 §2.4 + campos do planejador A3):
 * `windowAttempts` (limite de 6 por janela), `lastDailyCheckAt` (verificação
 * 09:00 BRT), `lastPartialRefreshAt` (âncora do refresh-partial) e
 * `retryAfterAt` (429/Retry-After) alimentam `planNext`.
 */
export const IngestStatusSchema = z.object({
  schemaVersion: z.literal(INGEST_STATUS_SCHEMA_VERSION),
  lottery: z.string().min(3),
  lastAttemptAt: NullableIso,
  lastSuccessAt: NullableIso,
  lastNewContestAt: NullableIso,
  lastContest: z.number().int().min(0).nullable(),
  phase: PhaseSchema,
  health: HealthSchema,
  errorClass: ErrorClassSchema.nullable(),
  consecutiveFailures: z.number().int().min(0),
  windowAttempts: z.number().int().min(0),
  nextAttemptAt: NullableIso,
  lastDailyCheckAt: NullableIso,
  lastPartialRefreshAt: NullableIso,
  retryAfterAt: NullableIso,
  circuit: CircuitSchema,
  updatedAt: IsoDateTime,
});

export type IngestStatus = z.infer<typeof IngestStatusSchema>;

/**
 * Status inicial de uma modalidade (1ª execução do worker): sem tentativas,
 * saúde `ok`, circuito fechado. O `phase` é recálculo do planejador a cada
 * tick; aqui vai o valor conservador `bootstrap` (o tick decide).
 */
export function defaultStatus(lottery: LotteryId, now: Date): IngestStatus {
  const iso = now.toISOString();
  return {
    schemaVersion: INGEST_STATUS_SCHEMA_VERSION,
    lottery,
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastNewContestAt: null,
    lastContest: null,
    phase: 'bootstrap',
    health: 'ok',
    errorClass: null,
    consecutiveFailures: 0,
    windowAttempts: 0,
    nextAttemptAt: null,
    lastDailyCheckAt: null,
    lastPartialRefreshAt: null,
    retryAfterAt: null,
    circuit: {},
    updatedAt: iso,
  };
}

/** Teto de tamanho na leitura (o status real tem ~1 KB; revisão adm-eng). */
export const STATUS_MAX_BYTES = 64 * 1024;

function statusPath(dataDir: string, lottery: LotteryId): string {
  return join(dataDir, lottery, 'status.json');
}

/**
 * Leitura TOLERANTE (docs/17 §2.4): ausente (ENOENT), malformado, versão
 * divergente ou rejeitado pelo schema → `undefined`. NUNCA lança e NUNCA
 * inventa: um status ruim não derruba a UI.
 */
export function readStatus(dataDir: string, lottery: LotteryId): IngestStatus | undefined {
  let raw: string;
  try {
    const path = statusPath(dataDir, lottery);
    // Arquivo regular e pequeno (revisão adm-eng): diretório, FIFO ou arquivo
    // gigante viram `undefined` sem ler tudo para a memória.
    const info = statSync(path);
    if (!info.isFile() || info.size > STATUS_MAX_BYTES) {
      return undefined;
    }
    raw = readFileSync(path, 'utf8');
  } catch {
    return undefined; // ENOENT (1ª execução) ou erro de I/O: tolerante
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const validated = IngestStatusSchema.safeParse(parsed);
  if (!validated.success || validated.data.lottery !== lottery) {
    return undefined;
  }
  return validated.data;
}

/**
 * Escrita ATÔMICA (tmp + rename no mesmo filesystem) do status, a ser
 * chamada SOB o lock da modalidade (D23 — escritor único; o chamador é o
 * worker da A5). Valida pelo schema ANTES de escrever (falha fechada; um
 * status inválido nunca substitui um válido). Permissão 0640 (D23).
 */
export function writeStatus(dataDir: string, lottery: LotteryId, status: IngestStatus): void {
  const validated = IngestStatusSchema.safeParse(status);
  if (!validated.success || validated.data.lottery !== lottery) {
    throw new Error(`writeStatus: status inválido para ${lottery} (recusado pelo schema)`);
  }
  const dir = join(dataDir, lottery);
  mkdirSync(dir, { recursive: true, mode: 0o750 }); // D23: diretórios 0750
  const tmpPath = join(dir, `status.json.tmp-${process.pid}`);
  const body = JSON.stringify(validated.data);
  try {
    // `flush` = fsync antes do rename (durabilidade após queda de energia,
    // como o store do D23; revisão adm-eng).
    writeFileSync(tmpPath, body, { encoding: 'utf8', mode: 0o640, flush: true });
    // rename atômico no MESMO filesystem (D23); tmp é único por pid, então
    // nunca colide com outro escritor (e o lock da modalidade exclui 2 escritores).
    renameSync(tmpPath, statusPath(dataDir, lottery));
  } catch (err) {
    rmSync(tmpPath, { force: true }); // sem resíduo de tmp em falha
    throw err;
  }
}
