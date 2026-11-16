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
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { join } from 'node:path';

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { toDomainDraw, type ParsedDrawShape } from '../../lotteries/core/caixa-schema';
import { getById } from '../../lotteries/core/registry';
import { SnapshotManifestSchema } from './read';
import type { SnapshotManifest } from '../types';

export interface ExistingSnapshot {
  draws: Draw[];
  meta: SnapshotManifest | null;
}

/** Snapshot existente corrompido — gravar por cima NÃO é permitido (código 4). */
export class SnapshotCorruptError extends Error {}

/** Lock ocupado (CLI sai com código 5): a CLI NUNCA toma lock alheio. */
export class LockBusyError extends Error {}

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

  const lotteryModule = getById(lottery);
  if (!lotteryModule?.snapshotSchema) {
    throw new SnapshotCorruptError(`modalidade sem bloco de dados: ${lottery}`);
  }

  let parsedSnapshot;
  try {
    parsedSnapshot = lotteryModule.snapshotSchema.safeParse(JSON.parse(drawsRaw));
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

  const draws = (parsedSnapshot.data as { draws: ParsedDrawShape[] }).draws.map(toDomainDraw);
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
  const lotteryModule = getById(lottery);
  if (!lotteryModule?.snapshotSchema) {
    throw new SnapshotCorruptError(`modalidade sem bloco de dados: ${lottery}`);
  }
  const bodyValidated = lotteryModule.snapshotSchema.safeParse(JSON.parse(body));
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

const LOCK_LEASE_MS = 15 * 60_000; // prazo de renovação do lease (sem efeito de tomada)
const HEARTBEAT_DEFAULT_MS = 60_000;

/**
 * Conteúdo do lease do lock (docs/09 §4.4): token de posse aleatório + pid +
 * hostname + timestamps. Criado com flag `wx` (O_EXCL) — a criação exclusiva
 * é TODO o protocolo de aquisição (reauditoria N1: fail-closed, sem
 * recuperação automática de lease vencido).
 */
export interface LockLease {
  token: string;
  pid: number;
  hostname: string;
  startedAt: string;
  renewedAt: string;
  command: string;
}

/** Dono do processo está vivo? (mesmo host) `process.kill(pid, 0)`. Usado
 * pelo comando de operador `ingest unlock` (docs/09 §4.2). */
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

/** rmSync tolerante: na pior hipótese fica um resíduo único e inofensivo. */
function rmSyncQuiet(path: string): void {
  try {
    rmSync(path, { force: true });
  } catch {
    // nome com randomUUID: resíduo único, não colide com ninguém
  }
}

/**
 * Devolve um arquivo movido ao lugar de origem SEM sobrescrever (veredito da
 * reauditoria): `linkSync` é o CAS preferido — falha com EEXIST se o destino
 * existir, nunca sobrescreve. Sem hardlink no filesystem, cai para rename
 * com checagem de existência. Se o destino estiver ocupado, o arquivo que
 * está lá é o lease atual válido e o movido — suplantado — é descartado.
 */
function restoreWithoutOverwrite(movedPath: string, originalPath: string): void {
  try {
    linkSync(movedPath, originalPath); // CAS: EEXIST se o destino existir
    rmSyncQuiet(movedPath); // o conteúdo agora vive no destino
    return;
  } catch (err) {
    if ((err as { code?: string }).code === 'EEXIST') {
      rmSyncQuiet(movedPath); // destino ocupado pelo lease atual válido
      return;
    }
  }
  // Filesystem sem hardlink: rename de volta SOMENTE se o destino não existe.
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

/**
 * Cria o arquivo de lease com `wx` (O_EXCL — toda a aquisição). O conteúdo é
 * escrito uma ÚNICA vez; a renovação (heartbeat) é feita por `utimes` no
 * próprio arquivo — NUNCA por reescrita de conteúdo (veredito da reauditoria:
 * escrita por caminho OU pelo descritor pode sobrescrever um lease alheio
 * trocado na janela; `utimes` só mexe no mtime, jamais no conteúdo).
 */
function createLeaseFile(lockPath: string, lease: LockLease): void {
  const fd = openSync(lockPath, 'wx'); // O_EXCL
  try {
    writeFileSync(fd, JSON.stringify(lease), 'utf8');
  } finally {
    closeSync(fd);
  }
}

/**
 * Renovação (heartbeat) por `utimes` NO PRÓPRIO arquivo: atualiza o mtime
 * (a frescura real do lock) sem NUNCA alterar conteúdo — não sobrescreve um
 * lease alheio trocado na janela, por nenhum método de troca (in-place ou
 * unlink+criar). Melhor-esforço: ENOENT (roubado/removido) ou I/O apenas
 * encerram este tique; `lockIsOurs` antes do persist segue como rede.
 */
function renewLeaseByMtime(lockPath: string): void {
  try {
    const now = new Date();
    utimesSync(lockPath, now, now);
  } catch {
    // sem conteúdo alterado, sem exceção propagada
  }
}

/**
 * Idade do lock em segundos para MENSAGENS: o mtime do arquivo é a última
 * renovação real (heartbeat via utimes); sem `stat`, cai para `renewedAt` do
 * conteúdo. `-1` = indeterminável.
 */
export function lockAgeSeconds(dataDir: string, lottery: LotteryId): number {
  const lockPath = join(dataDir, lottery, '.lock');
  try {
    return Math.max(0, Math.round((Date.now() - statSync(lockPath).mtimeMs) / 1000));
  } catch {
    const lease = readLease(lockPath);
    const renewedMs = lease === null ? NaN : Date.parse(lease.renewedAt);
    return Number.isFinite(renewedMs)
      ? Math.max(0, Math.round((Date.now() - renewedMs) / 1000))
      : -1;
  }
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
 * Executa `fn` sob o lock da modalidade (docs/09 §4.4, passo 1): lease com
 * TOKEN de posse (`randomUUID` + pid + hostname + startedAt/renewedAt),
 * criado com flag `wx` — a CRIAÇÃO EXCLUSIVA é todo o protocolo de aquisição
 * (reauditoria N1: desenho fail-closed; a recuperação automática de lease
 * vencido foi ELIMINADA porque cada mecanismo de tomada — rename, gate,
 * restore — abre outra corrida). Lock ocupado → a CLI FALHA com código 5
 * indicando quem detém (pid/host/idade), NUNCA toma o lock, nem vencido.
 * Heartbeat = `utimes` NO PRÓPRIO arquivo (só mtime, nunca conteúdo —
 * veredito final: não sobrescreve lease alheio trocado por nenhum método) e
 * o `release` faz rename atômico para nome único e CONFERE o token no
 * arquivo movido antes de apagar; token alheio é devolvido sem sobrescrever.
 * Lock órfão (processo morreu sem liberar) é resolvido pelo OPERADOR com
 * `ingest unlock --force --expect-token=<token>` (docs/09 §4.2) — nunca
 * automaticamente.
 */
export async function withLock<T>(
  dataDir: string,
  lottery: LotteryId,
  command: string,
  fn: (token: string) => Promise<T>,
  opts: { heartbeatMs?: number } = {},
): Promise<T> {
  const lockPath = join(dataDir, lottery, '.lock');
  mkdirSync(join(dataDir, lottery), { recursive: true });
  const now = new Date().toISOString();
  const lease: LockLease = {
    token: randomUUID(),
    pid: process.pid,
    hostname: hostname(),
    startedAt: now,
    renewedAt: now, // conteúdo é escrito UMA vez; frescura real = mtime (heartbeat)
    command,
  };
  acquire();
  const heartbeatMs = opts.heartbeatMs ?? HEARTBEAT_DEFAULT_MS;
  const heartbeat = setInterval(() => renewLeaseByMtime(lockPath), heartbeatMs);
  try {
    return await fn(lease.token);
  } finally {
    clearInterval(heartbeat);
    release();
  }

  function acquire(): void {
    try {
      createLeaseFile(lockPath, lease);
      return;
    } catch (err) {
      if ((err as { code?: string }).code !== 'EEXIST') {
        throw err;
      }
    }
    const current = readLease(lockPath);
    if (current === null) {
      throw new LockBusyError(
        `lock de ${lottery} presente mas ilegível — intervenção manual: 'ingest unlock --force --expect-token' (docs/09 §4.2) (código 5)`,
      );
    }
    const ageSeconds = lockAgeSeconds(dataDir, lottery);
    const expired = ageSeconds >= 0 && ageSeconds * 1000 > LOCK_LEASE_MS;
    throw new LockBusyError(
      `lock de ${lottery} ocupado por pid ${current.pid} em ${current.hostname} (lease ${
        expired ? 'VENCIDO há' : 'renovado há'
      } ${ageSeconds} s) — a CLI NUNCA toma lock alheio, nem vencido; se for órfão, use 'ingest unlock --force --expect-token=<token>' (docs/09 §4.2) (código 5)`,
    );
  }

  function release(): void {
    // RELEASE por rename CAS (veredito da reauditoria): movemos o arquivo e
    // conferimos o token no MOVIDO antes de apagar — nunca "ler + rmSync por
    // caminho", que apaga o lease de outrem trocado na janela.
    const releasedPath = `${lockPath}.releasing-${randomUUID()}`;
    try {
      renameSync(lockPath, releasedPath);
    } catch {
      return; // ENOENT (lock já não existe) ou I/O: nada nosso a apagar
    }
    const moved = readLease(releasedPath);
    if (moved !== null && moved.token === lease.token) {
      rmSyncQuiet(releasedPath); // comprovadamente o NOSSO: removemos de verdade
      return;
    }
    // Token não é o nosso (roubado/substituído): devolve SEM sobrescrever e
    // NÃO apaga.
    restoreWithoutOverwrite(releasedPath, lockPath);
  }
}

/**
 * Leitura do lease atual para o OPERADOR (`ingest unlock`, docs/09 §4.2):
 * mostra pid/host/idade/token de quem detém. `null` = sem lock.
 */
export function readLockLease(dataDir: string, lottery: LotteryId): LockLease | null {
  return readLease(join(dataDir, lottery, '.lock'));
}

/**
 * Remoção EXPLÍCITA do lock pelo OPERADOR (`ingest unlock --force
 * --expect-token=<token>`, docs/09 §4.2) — NUNCA no caminho automático da
 * ingestão. Rename atômico do lock para `lock.unlocking-<uuid>`, RELER o
 * arquivo movido e conferir o token; só então apagar. Token divergente (o
 * lock foi trocado na janela, inclusive por OUTRO unlock que venceu a
 * corrida) → devolver SEM sobrescrever (link) e sinalizar 'token-changed'
 * (a CLI sai com código 5). Fecha dois unlocks concorrentes: só quem move
 * COMPROVADAMENTE o arquivo com o token esperado remove.
 */
export function forceRemoveLockWithToken(
  dataDir: string,
  lottery: LotteryId,
  expectedToken: string,
  hooks?: {
    /** SOMENTE TESTE: pausa entre ler o lease e o rename de remoção. */
    beforeRename?: () => Promise<void> | void;
  },
): Promise<'removed' | 'gone' | 'token-changed'> {
  const lockPath = join(dataDir, lottery, '.lock');
  const unlockingPath = `${lockPath}.unlocking-${randomUUID()}`;
  return (async () => {
    if (hooks?.beforeRename) {
      await hooks.beforeRename();
    }
    try {
      renameSync(lockPath, unlockingPath);
    } catch (err) {
      if ((err as { code?: string }).code === 'ENOENT') {
        return 'gone'; // outro operador/processo já removeu: nada a fazer
      }
      throw err;
    }
    const moved = readLease(unlockingPath);
    if (moved !== null && moved.token === expectedToken) {
      rmSyncQuiet(unlockingPath); // comprovadamente o token esperado
      return 'removed';
    }
    restoreWithoutOverwrite(unlockingPath, lockPath); // devolve sem sobrescrever
    return 'token-changed';
  })();
}

/** sha256 hex de um texto (UTF-8) — mesmo algoritmo do read.ts. */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
