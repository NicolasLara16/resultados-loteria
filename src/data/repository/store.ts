/**
 * `DrawStore` — ESCRITA do snapshot (docs/09 §4.4, D23): lock de um escritor
 * por modalidade, gravação atômica (tmp + fsync + rename), manifesto sha256
 * e regras de idempotência do merge. SÓ a CLI usa; leitura é do read.ts.
 *
 * Sem `server-only` e sem `@/` (alcançado pela CLI, docs/09 §2.1).
 */

import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { join } from 'node:path';

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { DrawSnapshotSchema, toDomainDraw } from '../../lotteries/megasena/schema';
import { SnapshotManifestSchema } from './read';
import type { SnapshotManifest } from '../types';

export interface ExistingSnapshot {
  draws: Draw[];
  meta: SnapshotManifest | null;
}

/** Snapshot existente corrompido — gravar por cima NÃO é permitido (código 4). */
export class SnapshotCorruptError extends Error {}

/** Lock ocupado (CLI sai com código 5). */
export class LockBusyError extends Error {}

/** Lock perdido durante a execução (docs/13 ALTO-2). */
export class LockLostError extends Error {}

/**
 * Lê o snapshot existente (docs/13, ALTO-1: falha fechada):
 *
 * - snapshot VAZIO só quando AMBOS os arquivos (draws.json e meta.json) dão
 *   ENOENT (caso feliz: backfill/latest criam do zero);
 * - JSON malformado, manifesto incompleto/inválido, apenas UM dos arquivos
 *   presente, EACCES/EIO ou qualquer outro erro → `SnapshotCorruptError`
 *   (impeditivo): `persist` NÃO roda e nada é gravado por cima.
 *
 * Também valida o manifesto por schema aqui e na escrita/merge.
 */
export function readExisting(dataDir: string, lottery: LotteryId): ExistingSnapshot {
  const dir = join(dataDir, lottery);
  const drawsPath = join(dir, 'draws.json');
  const metaPath = join(dir, 'meta.json');

  let drawsRaw: string | null = null;
  let metaRaw: string | null = null;
  try {
    drawsRaw = readFileSync(drawsPath, 'utf8');
  } catch (err) {
    if ((err as { code?: string }).code !== 'ENOENT') {
      throw new SnapshotCorruptError(
        `draws.json ilegível em ${lottery}: ${String((err as Error).message).slice(0, 160)}`,
      );
    }
  }
  try {
    metaRaw = readFileSync(metaPath, 'utf8');
  } catch (err) {
    if ((err as { code?: string }).code !== 'ENOENT') {
      throw new SnapshotCorruptError(
        `meta.json ilegível em ${lottery}: ${String((err as Error).message).slice(0, 160)}`,
      );
    }
  }

  if (drawsRaw === null && metaRaw === null) {
    return { draws: [], meta: null }; // ambos ausentes: vazio (caso feliz)
  }
  if (drawsRaw === null || metaRaw === null) {
    throw new SnapshotCorruptError(
      `snapshot incompleto em ${lottery}: ${drawsRaw === null ? 'falta draws.json' : 'falta meta.json'} (falha fechada)`,
    );
  }

  let parsedSnapshot;
  try {
    parsedSnapshot = DrawSnapshotSchema.safeParse(JSON.parse(drawsRaw));
  } catch (err) {
    throw new SnapshotCorruptError(
      `draws.json malformado em ${lottery}: ${String(err).slice(0, 160)}`,
    );
  }
  if (!parsedSnapshot.success) {
    throw new SnapshotCorruptError(`draws.json rejeitado pelo schema em ${lottery}`);
  }

  let metaRawParsed: unknown;
  try {
    metaRawParsed = JSON.parse(metaRaw);
  } catch (err) {
    throw new SnapshotCorruptError(
      `meta.json malformado em ${lottery}: ${String(err).slice(0, 160)}`,
    );
  }
  const parsedMeta = SnapshotManifestSchema.safeParse(metaRawParsed);
  if (!parsedMeta.success || parsedMeta.data.lottery !== lottery) {
    throw new SnapshotCorruptError(`manifesto inválido em ${lottery} (schema)`);
  }
  const meta = parsedMeta.data as SnapshotManifest;

  if (meta.sha256 !== sha256Hex(drawsRaw)) {
    throw new SnapshotCorruptError(`snapshot corrompido em ${lottery} (sha256 divergente)`);
  }

  const draws = parsedSnapshot.data.draws.map(toDomainDraw);
  if (meta.generator.cli !== '1') {
    throw new SnapshotCorruptError(`manifesto sem generator.cli '1' em ${lottery}`);
  }
  if (draws.length > 0) {
    const first = draws[0];
    const last = draws[draws.length - 1];
    if (
      meta.firstContest !== first?.contest ||
      meta.lastContest !== last?.contest ||
      meta.count !== draws.length ||
      meta.count !== last!.contest - first!.contest + 1
    ) {
      throw new SnapshotCorruptError(`manifesto incoerente com draws em ${lottery}`);
    }
  } else if (meta.count !== 0) {
    throw new SnapshotCorruptError(`manifesto incoerente com draws vazio em ${lottery}`);
  }
  return { draws, meta };
}

export interface MergeOutcome {
  draws: Draw[];
  added: number;
  updated: number;
  /** `true` se um concurso oficial completo já gravado DIFERE do oficial novo (código 3). */
  officialChanged: boolean;
  /** Contests em que o oficial novo divergiu do gravado. */
  changedContests: number[];
}

/**
 * Regras de idempotência (docs/09 §4.4, passo 3):
 * - concurso idêntico: nada muda;
 * - `parcial → completo` ou `fallback → oficial`: substitui;
 * - `completo`/oficial já gravado que DIFERE de um oficial novo: NÃO substitui
 *   (sinaliza `officialChanged`; a CLI registra `ingest.official_changed` e
 *   sai com código 3).
 */
export function mergeDraws(existing: readonly Draw[], incoming: readonly Draw[]): MergeOutcome {
  const byContest = new Map<number, Draw>();
  for (const draw of existing) {
    byContest.set(draw.contest, draw);
  }
  let added = 0;
  let updated = 0;
  let officialChanged = false;
  const changedContests: number[] = [];
  for (const incomingDraw of incoming) {
    const current = byContest.get(incomingDraw.contest);
    if (!current) {
      byContest.set(incomingDraw.contest, incomingDraw);
      added += 1;
      continue;
    }
    if (isSameDraw(current, incomingDraw)) {
      // Idêntico: nada muda no CONTEÚDO — mas a reconciliação oficializa a
      // origem quando o gravado era espelho não verificado (docs/09 §4.2).
      if (!current.source.verifiedOfficial && incomingDraw.source.verifiedOfficial) {
        byContest.set(incomingDraw.contest, incomingDraw);
        updated += 1;
      }
      continue;
    }
    const incomingOfficial = incomingDraw.source.kind !== 'fallback-comunitario';
    const currentOfficial = current.source.kind !== 'fallback-comunitario';
    if (current.status === 'completo' && currentOfficial && incomingOfficial) {
      officialChanged = true;
      changedContests.push(incomingDraw.contest);
      continue; // não substitui; prevalece o gravado + alerta
    }
    if (current.status === 'parcial' && incomingDraw.status === 'completo') {
      byContest.set(incomingDraw.contest, incomingDraw);
      updated += 1;
      continue;
    }
    if (currentOfficial && !incomingOfficial) {
      continue; // o oficial gravado prevalece sobre o espelho
    }
    // fallback → oficial (mesmo contest) ou oficial sobre parcial: substitui
    byContest.set(incomingDraw.contest, incomingDraw);
    updated += 1;
  }
  const draws = [...byContest.values()].sort((a, b) => a.contest - b.contest);
  return { draws, added, updated, officialChanged, changedContests };
}

/** Igualdade campo a campo, ignorando a rastreabilidade de origem (P12). */
function isSameDraw(a: Draw, b: Draw): boolean {
  const copyA: Draw = { ...a };
  const copyB: Draw = { ...b };
  delete (copyA as Partial<Draw>).source;
  delete (copyB as Partial<Draw>).source;
  return JSON.stringify(copyA) === JSON.stringify(copyB);
}

export interface WriteMetaInput {
  lastFetchedAt: string;
  checkedAt: string;
  partialContests: number[];
  unverifiedContests: number[];
  command: string;
  /**
   * Gerador do snapshot: '1' = CLI real (invariante SEM lacunas, docs/09
   * §1.3); 'fixture' = repositório de fixtures (histórico amostral, pode ter
   * lacunas — nunca é publicado como contínuo).
   */
  generator?: string;
}

/**
 * fsync do arquivo/diretório (docs/13, MEDIO-3; reavaliação N3): em
 * Linux/outros sistemas o erro é PROPAGADO (durabilidade exigida na VPS).
 * Apenas em `win32` o erro é absorvido — e SOMENTE para os códigos conhecidos
 * de fsync de diretório (EPERM/EISDIR/EINVAL); outros erros também propagam no
 * Windows. O descritor é fechado em `finally`, mesmo quando `fsync` falha.
 */
function tryFsync(path: string, mode: 'r' | 'r+'): void {
  let fd: number | null = null;
  let failure: unknown = null;
  try {
    fd = openSync(path, mode);
    try {
      fsyncSync(fd);
    } catch (err) {
      failure = err; // o close NÃO substitui o erro do fsync
    }
  } catch (err) {
    failure = err; // openSync falhou: nada a fechar
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch (closeErr) {
        failure ??= closeErr; // prioridade ao erro do fsync
      }
    }
  }
  if (failure !== null) {
    const code = (failure as { code?: string }).code;
    const knownWindowsDirFsync = code === 'EPERM' || code === 'EISDIR' || code === 'EINVAL';
    if (process.platform === 'win32' && knownWindowsDirFsync) {
      return; // best-effort APENAS no Windows (dev local) e só nesses códigos
    }
    throw failure;
  }
}

/**
 * Gravação atômica do snapshot (docs/09 §4.4, passos 4–6):
 * valida snapshot e manifesto por schema (N2) ANTES de qualquer rename;
 * depois `draws.json.tmp-<pid>` e `meta.json.tmp-<pid>` + fsync, os renames e
 * o fsync do diretório. O manifesto leva o sha256 do ARQUIVO GRAVADO e
 * permissões 0750/0640.
 * Invariante (D23): snapshot da CLI ('1') SEM lacunas (count = last−first+1).
 */
export function writeSnapshot(
  dataDir: string,
  lottery: LotteryId,
  draws: readonly Draw[],
  metaInput: WriteMetaInput,
): SnapshotManifest {
  if (draws.length === 0) {
    throw new Error('writeSnapshot: recusado gravar snapshot vazio');
  }
  const generator = metaInput.generator ?? '1';
  // Falha fechada: rejeita lacuna em snapshot real (docs/09 §1.3).
  const ordered = [...draws].sort((a, b) => a.contest - b.contest);
  const first = ordered[0] as Draw;
  const last = ordered[ordered.length - 1] as Draw;
  if (generator === '1' && ordered.length !== last.contest - first.contest + 1) {
    throw new SnapshotCorruptError(
      `recusado gravar snapshot com lacunas em ${lottery} (${first.contest}..${last.contest}, ${ordered.length} concursos)`,
    );
  }

  const dir = join(dataDir, lottery);
  mkdirSync(dir, { recursive: true });
  try {
    writeFileSync(join(dir, 'perms.marker'), '', { mode: 0o750 });
    rmSync(join(dir, 'perms.marker'), { force: true });
  } catch {
    // Windows/chmod: melhor esforço (0750/0640 são exigidos no Linux da VPS).
  }

  const body = JSON.stringify({ schemaVersion: 1, lottery, draws: ordered });

  // N2 (docs/13, reavaliação): TODOS os insumos e o manifesto são validados
  // ANTES de qualquer escrita/rename. Falha aqui NUNCA deixa um draws.json
  // novo publicado com manifesto velho (o que derrubaria a leitura em
  // fail-closed). Antes, draws.json era renomeado antes da validação do meta.
  const bodyValidated = DrawSnapshotSchema.safeParse(JSON.parse(body));
  if (!bodyValidated.success) {
    throw new SnapshotCorruptError(`snapshot recusado pelo schema em ${lottery} (falha fechada)`);
  }
  const meta: SnapshotManifest = {
    schemaVersion: 1,
    lottery,
    sha256: sha256Hex(body),
    count: ordered.length,
    firstContest: first.contest,
    lastContest: last.contest,
    lastFetchedAt: metaInput.lastFetchedAt,
    checkedAt: metaInput.checkedAt,
    partialContests: metaInput.partialContests,
    unverifiedContests: metaInput.unverifiedContests,
    generator: { cli: generator, schema: 1 },
  };
  // ALTO-1: o manifesto também é validado por schema NA ESCRITA (fail-closed).
  const metaValidated = SnapshotManifestSchema.safeParse(meta);
  if (!metaValidated.success) {
    throw new SnapshotCorruptError(`manifesto recusado pelo schema em ${lottery} (falha fechada)`);
  }

  const tmpDraws = join(dir, `draws.json.tmp-${process.pid}`);
  writeFileSync(tmpDraws, body, { encoding: 'utf8', mode: 0o640 });
  tryFsync(tmpDraws, 'r+');
  const tmpMeta = join(dir, `meta.json.tmp-${process.pid}`);
  writeFileSync(tmpMeta, JSON.stringify(meta), { encoding: 'utf8', mode: 0o640 });
  tryFsync(tmpMeta, 'r+');

  // Só depois de tudo validado e estável em tmp: os renames (seção crítica).
  renameSync(tmpDraws, join(dir, 'draws.json'));
  renameSync(tmpMeta, join(dir, 'meta.json'));

  tryFsync(dir, 'r'); // fsync do diretório (Linux da VPS)
  return meta;
}

/**
 * Conteúdo do lease do lock (docs/13, ALTO-2): token de posse aleatório +
 * pid + hostname + timestamps. Criado com flag `wx` (O_EXCL).
 */
export interface LockLease {
  token: string;
  pid: number;
  hostname: string;
  startedAt: string;
  renewedAt: string;
  command: string;
}

const LOCK_LEASE_MS = 15 * 60_000; // lease válido entre renovações
const HEARTBEAT_DEFAULT_MS = 60_000;
/**
 * Gate de recuperação (N1): lease CURTO que serializa a tomada de um lease
 * vencido — a seção crítica dele (ler-conferir-mover-criar) dura
 * milissegundos; um gate vencido/ilegível é recuperado pelo mesmo protocolo
 * do lease principal, sem travar a recuperação para sempre.
 */
const RECOVERY_GATE_MS = 15_000;

/**
 * Lease do gate de recuperação (N1-a): criado com `wx` em `<lock>.recovery`;
 * só quem o detém executa a recuperação do lease principal. Exportado para os
 * testes de interleaving.
 */
export interface RecoveryGateLease {
  token: string;
  pid: number;
  hostname: string;
  createdAt: string;
}

/**
 * Ganchos de interleaving — SOMENTE TESTE (docs/13 N1): pontos de pausa
 * injetáveis que reproduzem deterministicamente a janela da recuperação
 * concorrente. Produção nunca os passa.
 */
export interface LockHooks {
  /** Chamado após confirmar lease vencido + dono morto + mesmo host. */
  afterExpiredLease?: (lease: LockLease) => Promise<void> | void;
  /** Chamado sob o gate, após reconfirmar o lease e ANTES do rename de tomada. */
  beforeRecoveryRename?: (lease: LockLease) => Promise<void> | void;
}

/** Dono do processo está vivo? (mesmo host) `process.kill(pid, 0)`. */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as { code?: string }).code !== 'ESRCH';
  }
}

function readLease(lockPath: string): LockLease | null {
  try {
    const parsed = JSON.parse(readFileSync(lockPath, 'utf8')) as Partial<LockLease>;
    if (
      typeof parsed.token !== 'string' ||
      typeof parsed.pid !== 'number' ||
      typeof parsed.hostname !== 'string' ||
      typeof parsed.renewedAt !== 'string'
    ) {
      return null; // conteúdo ininteligível → não é um lease reconhecível
    }
    return parsed as LockLease;
  } catch {
    return null;
  }
}

/** Conteúdo bruto do arquivo, ou `null` em qualquer erro de leitura. */
function readTextOrNull(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function parseGateLease(raw: string | null): RecoveryGateLease | null {
  if (raw === null) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<RecoveryGateLease>;
    if (
      typeof parsed.token !== 'string' ||
      typeof parsed.pid !== 'number' ||
      typeof parsed.hostname !== 'string' ||
      typeof parsed.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(parsed.createdAt))
    ) {
      return null; // conteúdo ininteligível → gate não é reconhecível
    }
    return parsed as RecoveryGateLease;
  } catch {
    return null;
  }
}

/** rmSync tolerante: na pior hipótese fica um resíduo único e inofensivo. */
function rmSyncQuiet(path: string): void {
  try {
    rmSync(path, { force: true });
  } catch {
    // nome com randomUUID: resíduo único, não colide com ninguém
  }
}

/**
 * Devolve um arquivo movido ao lugar de origem SEM sobrescrever (N1): rename
 * de volta SOMENTE se o destino não existe; se existir, o que está no lugar é
 * o lease publicado depois do nosso rename (o válido) e o movido — suplantado
 * — é descartado.
 */
function restoreMovedFile(movedPath: string, originalPath: string): void {
  if (existsSync(originalPath)) {
    rmSyncQuiet(movedPath);
    return;
  }
  try {
    renameSync(movedPath, originalPath);
  } catch {
    rmSyncQuiet(movedPath);
  }
}

function writeLease(lockPath: string, command: string, token: string): void {
  const lease: LockLease = {
    token,
    pid: process.pid,
    hostname: hostname(),
    startedAt: new Date().toISOString(),
    renewedAt: new Date().toISOString(),
    command,
  };
  const fd = openSync(lockPath, 'wx'); // O_EXCL
  writeFileSync(fd, JSON.stringify(lease), 'utf8');
  closeSync(fd);
}

function renewLease(lockPath: string, token: string): void {
  const lease = readLease(lockPath);
  if (lease === null || lease.token !== token) {
    return; // lock perdido: NÃO sobrescreve o alheio
  }
  lease.renewedAt = new Date().toISOString();
  writeFileSync(lockPath, JSON.stringify(lease), 'utf8');
}

/**
 * O token no arquivo ainda é o nosso? (redução da seção crítica: o backfill
 * confere antes de cada persist — docs/13, ALTO-2.)
 */
export function lockIsOurs(dataDir: string, lottery: LotteryId, token: string): boolean {
  const lease = readLease(join(dataDir, lottery, '.lock'));
  return lease !== null && lease.token === token;
}

/**
 * Executa `fn` sob o lock da modalidade (docs/09 §4.4, passo 1; docs/13
 * ALTO-2): lease com TOKEN de posse (`randomUUID` + pid + hostname +
 * startedAt/renewedAt), criado com flag `wx`. Nunca toma lock só pela idade:
 * recupera apenas se o lease expirou (sem renovação) E o dono estiver
 * COMPROVADAMENTE morto (mesmo host e `process.kill(pid,0)` → ESRCH). Host
 * diferente ou dúvida → recusa pedindo intervenção manual. Renova
 * periodicamente (heartbeat) e no `finally` libera SOMENTE se o token do
 * arquivo ainda for o nosso.
 *
 * Recuperação EXCLUSIVA do lease vencido (docs/13 N1), com dois cintos:
 * - (a) GATE: a tomada é serializada por `<lock>.recovery`, criado com `wx` e
 *   com lease curto — só quem o detém executa ler-confere-move-cria; gate
 *   vencido/ilegível é recuperado pelo MESMO protocolo do lease principal.
 * - (b) IDENTIDADE: o rename é atômico mas NÃO é CAS — após mover o arquivo,
 *   o conteúdo movido é CONFERIDO contra o token lido antes; se divergir
 *   (alguém publicou um lease novo na janela), o arquivo é devolvido SEM
 *   sobrescrever e o processo aborta como perdedor (código 5).
 */
export async function withLock<T>(
  dataDir: string,
  lottery: LotteryId,
  command: string,
  fn: (token: string) => Promise<T>,
  opts: {
    heartbeatMs?: number;
    isProcessAlive?: (pid: number) => boolean;
    hooks?: LockHooks;
  } = {},
): Promise<T> {
  const lockPath = join(dataDir, lottery, '.lock');
  const gatePath = `${lockPath}.recovery`;
  mkdirSync(join(dataDir, lottery), { recursive: true });
  const alive = opts.isProcessAlive ?? isProcessAlive;
  const hooks = opts.hooks;
  const token = randomUUID();
  await acquire();
  const heartbeatMs = opts.heartbeatMs ?? HEARTBEAT_DEFAULT_MS;
  const heartbeat = setInterval(() => renewLease(lockPath, token), heartbeatMs);
  try {
    return await fn(token);
  } finally {
    clearInterval(heartbeat);
    release();
  }

  function leaseExpired(lease: LockLease): boolean {
    const renewedAt = Date.parse(lease.renewedAt);
    return Number.isFinite(renewedAt) && Date.now() - renewedAt > LOCK_LEASE_MS;
  }

  async function acquire(): Promise<void> {
    try {
      writeLease(lockPath, command, token);
      return;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== 'EEXIST') {
        throw err;
      }
    }
    const lease = readLease(lockPath);
    if (lease === null) {
      throw new LockBusyError(
        `lock de ${lottery} com conteúdo irreconhecível — intervenção manual necessária (código 5)`,
      );
    }
    if (lease.hostname !== hostname()) {
      throw new LockBusyError(
        `lock de ${lottery} pertence a outro host (${lease.hostname}) — intervenção manual necessária (código 5)`,
      );
    }
    if (!leaseExpired(lease) || alive(lease.pid)) {
      throw new LockBusyError(`lock de ${lottery} ocupado (código 5)`);
    }
    if (hooks?.afterExpiredLease) {
      await hooks.afterExpiredLease(lease);
    }
    await recoverExpiredLease(lease);
  }

  /**
   * Tomada EXCLUSIVA do lease vencido (docs/13 N1): gate de recuperação +
   * conferência de identidade do arquivo movido. Só o processo que move
   * COMPROVADAMENTE o lease vencido que leu vira escritor; todos os demais
   * abortam com código 5 — inclusive quem ler o lease morto antes e chegar
   * depois do vencedor.
   */
  async function recoverExpiredLease(dead: LockLease): Promise<void> {
    const gateToken = randomUUID();
    if (!acquireRecoveryGate(gateToken)) {
      throw new LockBusyError(`lock de ${lottery} em recuperação por outro processo (código 5)`);
    }
    try {
      // Reconfirmação SOB o gate: o lease pode ter mudado entre a nossa
      // primeira leitura e a entrada na seção crítica da recuperação.
      const current = readLease(lockPath);
      if (current === null) {
        // Ausente (ex.: recuperador anterior moveu e morreu): quem vencer o
        // `wx` vira escritor, sem mover nada.
        try {
          writeLease(lockPath, command, token);
          return;
        } catch (err) {
          if ((err as { code?: string }).code === 'EEXIST') {
            throw new LockBusyError(`lock de ${lottery} ocupado (código 5)`);
          }
          throw err;
        }
      }
      if (current.token !== dead.token || !leaseExpired(current) || alive(current.pid)) {
        // Lease novo de outrem, renovado ou com dono vivo: perdemos.
        throw new LockBusyError(`lock de ${lottery} ocupado (código 5)`);
      }
      if (hooks?.beforeRecoveryRename) {
        await hooks.beforeRecoveryRename(current);
      }
      takeOverExpiredLease(current);
    } finally {
      releaseGateIfOurs(gateToken);
    }
  }

  /**
   * Move o lease vencido e SÓ assume o lock se o conteúdo movido for o token
   * lido (N1-b). O rename é atômico mas NÃO é CAS: entre a leitura e o
   * rename, outro processo pode ter publicado um lease NOVO no lugar — mover
   * esse arquivo alheio e criar o nosso por cima era exatamente o achado.
   * Assumimos o lock APENAS quando o arquivo movido é comprovadamente o
   * lease vencido que lemos.
   */
  function takeOverExpiredLease(confirmed: LockLease): void {
    const expiredPath = `${lockPath}.expired-${randomUUID()}`;
    try {
      renameSync(lockPath, expiredPath);
    } catch {
      // ENOENT: outro recuperador já moveu o lease vencido (o lock novo dele
      // está no lugar); outro erro: I/O. Em ambos não somos donos (código 5).
      throw new LockBusyError(`lock de ${lottery} ocupado (código 5)`);
    }
    const moved = readLease(expiredPath);
    if (moved === null || moved.token !== confirmed.token) {
      // NÃO é o arquivo que lemos: na janela entre a nossa leitura e o nosso
      // rename, um lease NOVO de outrem foi publicado. NUNCA assumimos o
      // lock: devolvemos o arquivo SEM sobrescrever e abortamos.
      restoreMovedFile(expiredPath, lockPath);
      throw new LockBusyError(`lock de ${lottery} ocupado (código 5)`);
    }
    try {
      writeLease(lockPath, command, token); // wx: caminho livre pelo NOSSO rename
    } catch (err) {
      restoreMovedFile(expiredPath, lockPath); // devolve o vencido ou descarta
      if ((err as { code?: string }).code === 'EEXIST') {
        // Um adquirente fresco criou o lease dele entre o nosso rename e o
        // nosso create: ele é o dono; o nosso token NUNCA chegou a valer.
        throw new LockBusyError(`lock de ${lottery} ocupado (código 5)`);
      }
      throw err;
    }
    rmSyncQuiet(expiredPath); // o lease vencido movido: sem resíduo
  }

  /** Cria o lease do gate com `wx`; false se já existe (recuperação em curso). */
  function createGateLease(gateToken: string): boolean {
    const gate: RecoveryGateLease = {
      token: gateToken,
      pid: process.pid,
      hostname: hostname(),
      createdAt: new Date().toISOString(),
    };
    try {
      const fd = openSync(gatePath, 'wx'); // O_EXCL
      try {
        writeFileSync(fd, JSON.stringify(gate), 'utf8');
      } finally {
        closeSync(fd);
      }
      return true;
    } catch (err) {
      if ((err as { code?: string }).code === 'EEXIST') {
        return false;
      }
      throw err;
    }
  }

  /**
   * Serializa a recuperação (N1-a): gate criado com `wx`; gate vencido ou
   * ilegível (ex.: criador morreu no meio da escrita) é tomado com o MESMO
   * protocolo de identidade do lease principal — ler → mover → conferir o
   * conteúdo movido → criar — de modo que até a recuperação do gate é
   * exclusiva.
   */
  function acquireRecoveryGate(gateToken: string): boolean {
    if (createGateLease(gateToken)) {
      return true;
    }
    const staleRaw = readTextOrNull(gatePath);
    const stale = parseGateLease(staleRaw);
    if (stale !== null && Date.now() - Date.parse(stale.createdAt) <= RECOVERY_GATE_MS) {
      return false; // outra recuperação EM ANDAMENTO (gate fresco)
    }
    const expiredGatePath = `${gatePath}.expired-${randomUUID()}`;
    try {
      renameSync(gatePath, expiredGatePath);
    } catch {
      // ENOENT (outro recuperador já moveu o gate) ou I/O: recusa sem criar.
      return false;
    }
    const movedRaw = readTextOrNull(expiredGatePath);
    if (movedRaw === null || movedRaw !== staleRaw) {
      // Gate movido difere do que lemos (gate novo de outrem): devolve sem
      // sobrescrever e recusa.
      restoreMovedFile(expiredGatePath, gatePath);
      return false;
    }
    if (!createGateLease(gateToken)) {
      // Alguém publicou um gate NOVO entre o nosso rename e o nosso create:
      // o dele vale; o gate vencido movido volta ao lugar (ou é descartado).
      restoreMovedFile(expiredGatePath, gatePath);
      return false;
    }
    rmSyncQuiet(expiredGatePath); // gate vencido movido: sem resíduo
    return true;
  }

  function releaseGateIfOurs(gateToken: string): void {
    const gate = parseGateLease(readTextOrNull(gatePath));
    if (gate !== null && gate.token === gateToken) {
      rmSyncQuiet(gatePath); // só o NOSSO gate é removido
    }
  }

  function release(): void {
    const lease = readLease(lockPath);
    if (lease !== null && lease.token === token) {
      rmSync(lockPath, { force: true }); // só o NOSSO lock é removido
    }
    // token diferente (roubado/substituído): o lock alheio NÃO é apagado.
  }
}

/** sha256 hex de um texto (UTF-8) — mesmo algoritmo do read.ts. */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
