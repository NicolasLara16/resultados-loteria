/**
 * `DrawRepository` — leitura e VERIFICAÇÃO do snapshot (docs/09 §2.1/§2.2).
 *
 * Verificação (D23, falha fechada): sha256 do `draws.json` contra o manifesto
 * (`meta.json`), schema (`DrawSnapshotSchema`) e consistência (ordem
 * crescente, sem lacunas, datas coerentes com o número do concurso). Qualquer
 * divergência devolve `{ ok: false, reason: 'integrity' }` — nunca um dado
 * suspeito.
 *
 * Sem `server-only` e sem `@/` (alcançado pela CLI, docs/09 §2.1). Apenas
 * leitura: a escrita é do `DrawStore` (L5).
 */

import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { assertContestDateOrder } from '../../lotteries/core/adapt-common';
import { toDomainDraw, type ParsedDrawShape } from '../../lotteries/core/caixa-schema';
import { getById } from '../../lotteries/core/registry';
import type { SnapshotManifest } from '../types';
import type { DrawRepository, UnavailableReason } from '../types';

/**
 * Validação Zod do MANIFESTO na leitura (A2 do parecer do L4): schemaVersion
 * 1, lottery = a pedida, sha256 hex-64, inteiros, datas ISO e
 * `generator.cli = '1'` (só a CLI produz snapshot de produção).
 */
const IsoDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

export const SnapshotManifestSchema = z.looseObject({
  schemaVersion: z.literal(1),
  lottery: z.string().min(3),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  count: z.number().int().min(0),
  firstContest: z.number().int().min(1),
  lastContest: z.number().int().min(1),
  lastFetchedAt: IsoDateTime,
  checkedAt: IsoDateTime,
  partialContests: z.array(z.number().int().min(1)),
  unverifiedContests: z.array(z.number().int().min(1)),
  generator: z.looseObject({ cli: z.literal('1'), schema: z.number().int() }),
});

export type SnapshotManifestParsed = z.infer<typeof SnapshotManifestSchema>;

export interface ReadVerifiedResult {
  ok: true;
  draws: readonly Draw[];
  meta: SnapshotManifest;
}

export type ReadFailedResult = { ok: false; reason: UnavailableReason };

export type ReadOutcome = ReadVerifiedResult | ReadFailedResult;

/** sha256 hex de um texto (UTF-8), mesmo algoritmo do store. */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Fábrica do `DrawRepository` sobre um diretório de snapshot
 * (`$DATA_DIR/<lottery>/draws.json` + `meta.json`). Expõe `dataDir` para o
 * cache do service (stat do manifesto) — o repositório de fixture usa outra
 * pasta, onde não há `meta.json`.
 */
export function createDrawRepository(dataDir: string): DrawRepository & { dataDir: string } {
  return {
    dataDir,
    read: (lottery: LotteryId): Promise<ReadOutcome> => readSnapshot(dataDir, lottery),
  };
}

/** Lê e verifica o snapshot de UMA modalidade. Falha fechada (D23). */
export async function readSnapshot(dataDir: string, lottery: LotteryId): Promise<ReadOutcome> {
  const lotteryModule = getById(lottery);
  if (!lotteryModule?.snapshotSchema || !lotteryModule.assertConsistency) {
    return { ok: false, reason: 'snapshot-missing' };
  }

  const dir = join(dataDir, lottery);
  let drawsRaw: string;
  let metaRaw: string;
  try {
    [drawsRaw, metaRaw] = await Promise.all([
      readFile(join(dir, 'draws.json'), 'utf8'),
      readFile(join(dir, 'meta.json'), 'utf8'),
    ]);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'ENOENT') {
      return { ok: false, reason: 'snapshot-missing' };
    }
    return { ok: false, reason: 'io' };
  }

  let meta: SnapshotManifest;
  try {
    const parsedMeta = SnapshotManifestSchema.safeParse(JSON.parse(metaRaw));
    if (!parsedMeta.success || parsedMeta.data.lottery !== lottery) {
      return { ok: false, reason: 'integrity' };
    }
    meta = parsedMeta.data as SnapshotManifest;
  } catch {
    return { ok: false, reason: 'integrity' };
  }
  if (meta.sha256 !== sha256Hex(drawsRaw)) {
    return { ok: false, reason: 'integrity' };
  }

  let rawDraws: ParsedDrawShape[];
  try {
    const parsedSnapshot = lotteryModule.snapshotSchema.safeParse(JSON.parse(drawsRaw));
    if (!parsedSnapshot.success) {
      return { ok: false, reason: 'integrity' };
    }
    rawDraws = (parsedSnapshot.data as { draws: ParsedDrawShape[] }).draws;
  } catch {
    return { ok: false, reason: 'integrity' };
  }

  const draws = rawDraws.map(toDomainDraw);
  // Consistência por concurso (D23): o schema sozinho não exige as faixas
  // do resultado completo nem a coerência acumulado/special — reaplica aqui.
  const now = new Date().toISOString();
  for (const draw of draws) {
    try {
      lotteryModule.assertConsistency(draw, now);
    } catch {
      return { ok: false, reason: 'integrity' };
    }
  }
  // Consistência do conjunto: ordenado e datas coerentes com o número.
  for (let i = 1; i < draws.length; i++) {
    const prev = draws[i - 1];
    const next = draws[i];
    if (!prev || !next) {
      return { ok: false, reason: 'integrity' };
    }
    if (next.contest <= prev.contest) {
      return { ok: false, reason: 'integrity' };
    }
    try {
      assertContestDateOrder(prev, next);
    } catch {
      return { ok: false, reason: 'integrity' };
    }
  }
  if (draws.length > 0) {
    const first = draws[0];
    const last = draws[draws.length - 1];
    if (
      meta.firstContest !== first?.contest ||
      meta.lastContest !== last?.contest ||
      meta.count !== draws.length
    ) {
      return { ok: false, reason: 'integrity' };
    }
    // SEM LACUNAS (docs/09 §1.3) — invariante do snapshot de produção (A2:
    // manifesto tem generator.cli = '1' OBRIGATÓRIO; sem exceção de fixture,
    // que só serviria para burlar a invariante com meta forjado).
    if (meta.count !== last!.contest - first!.contest + 1) {
      return { ok: false, reason: 'integrity' };
    }
  } else if (meta.count !== 0) {
    return { ok: false, reason: 'integrity' };
  }

  return { ok: true, draws, meta };
}

/** `stat` barato do manifesto, para o cache do service (docs/09 §2.3). */
export async function statSnapshotMeta(
  dataDir: string,
  lottery: LotteryId,
): Promise<{ mtimeMs: number; sha256: string } | null> {
  try {
    const dir = join(dataDir, lottery);
    const [metaStat, drawsStat] = await Promise.all([
      stat(join(dir, 'meta.json')),
      stat(join(dir, 'draws.json')),
    ]);
    const meta = await readFile(join(dir, 'meta.json'), 'utf8');
    const parsed = JSON.parse(meta) as { sha256?: string };
    return {
      mtimeMs: Math.max(metaStat.mtimeMs, drawsStat.mtimeMs),
      sha256: parsed.sha256 ?? '',
    };
  } catch {
    return null;
  }
}
