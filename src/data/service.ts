/**
 * `DrawService` — estados para as páginas e a API (docs/09 §2.2/§2.3, D28).
 *
 * `import 'server-only'` (docs/09 §2.1): importar este módulo num Client
 * Component QUEBRA o build — nada daqui entra no bundle do cliente. Nos testes
 * (Vitest, Node puro) o pacote é mapeado para o módulo vazio (vitest.config.mts).
 */
import 'server-only';

import type { Draw, LotteryId } from '../lotteries/core/types';
import { createDrawRepository, statSnapshotMeta } from './repository/read';
import { readStatus } from './ingest/status';
import type { IngestStatus } from './ingest/status';
import type { DataState, DrawPage, DrawRepository, DrawService, SnapshotInfo } from './types';

const PAGE_SIZE = 20 as const;
const MAX_DAYS_STALE_WITHOUT_NEXT_DATE = 4;
const MS_PER_DAY = 86_400_000;

export { PAGE_SIZE };

/** Cache em memória: só relê e reverifica quando o snapshot muda (§2.3). */
interface CacheEntry {
  mtimeMs: number;
  sha256: string;
  draws: readonly Draw[];
  metaFetchedAt: string;
  metaCheckedAt: string;
}

/** Data/hora corrente em America/Sao_Paulo, como partes locais (D28/P7). */
export function nowInSaoPaulo(now: Date = new Date()): {
  date: string;
  hour: number;
  weekday: number;
} {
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
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const hourRaw = get('hour');
  const hour = hourRaw === '24' ? 0 : Number(hourRaw);
  const weekdayLabel = get('weekday');
  const weekday =
    weekdayLabel === 'Sun'
      ? 0
      : weekdayLabel === 'Mon'
        ? 1
        : weekdayLabel === 'Tue'
          ? 2
          : weekdayLabel === 'Wed'
            ? 3
            : weekdayLabel === 'Thu'
              ? 4
              : weekdayLabel === 'Fri'
                ? 5
                : 6;
  return { date, hour, weekday };
}

/**
 * Regra de desatualização (docs/09 §2.3, D28). `null` = em dia.
 * - com `nextDrawDate`: stale quando, em America/Sao_Paulo, já passou das
 *   23:59 do dia de `nextDrawDate` e o `nextContest` não existe no snapshot;
 * - sem `nextDrawDate`: stale se `checkedAt` tem mais de 4 dias;
 * - concurso `parcial` há mais de 24 h também é stale.
 */
export function computeStaleReason(
  draw: Draw,
  checkedAt: string,
  now: Date = new Date(),
): 'ingest-overdue' | null {
  const local = nowInSaoPaulo(now);
  // Concurso parcial há mais de 24 h:
  if (draw.status === 'parcial') {
    const drawMs = Date.parse(`${draw.drawDate}T23:59:59Z`);
    if (!Number.isNaN(drawMs) && now.getTime() - drawMs > MS_PER_DAY) {
      return 'ingest-overdue';
    }
  }
  if (draw.nextDrawDate !== undefined) {
    if (
      local.date > draw.nextDrawDate &&
      (draw.nextContest === undefined || draw.nextContest > draw.contest)
    ) {
      // Passou da virada do dia de nextDrawDate (23:59 BRT) sem o concurso novo.
      return 'ingest-overdue';
    }
    return null;
  }
  const checkedMs = Date.parse(checkedAt);
  if (
    Number.isNaN(checkedMs) ||
    now.getTime() - checkedMs > MAX_DAYS_STALE_WITHOUT_NEXT_DATE * MS_PER_DAY
  ) {
    return 'ingest-overdue';
  }
  return null;
}

function snapshotInfoFrom(draws: readonly Draw[], checkedAt: string): SnapshotInfo {
  const first = draws[0];
  const last = draws[draws.length - 1];
  return {
    firstContest: first?.contest ?? 0,
    lastContest: last?.contest ?? 0,
    count: draws.length,
    fetchedAt: last?.source.fetchedAt ?? checkedAt,
    checkedAt,
  };
}

/**
 * Opções da fábrica do service. O relógio (`now`) é injetável para os testes
 * (determinismo, docs/09 §7): em produção o default é o relógio real, e a
 * regra de staleness (computeStaleReason, docs/09 §2.3) não muda.
 */
export interface DrawServiceOptions {
  /** Relógio de referência para a regra de stale. Default: `() => new Date()`. */
  now?: () => Date;
}

/**
 * Fábrica do `DrawService` sobre um `DrawRepository` (produção ou fixtures).
 * Nunca lança: estados `unavailable` cobrem falha de leitura (docs/09 §2.3).
 */
export function createDrawService(
  repository: DrawRepository,
  options: DrawServiceOptions = {},
): DrawService {
  const now = options.now ?? (() => new Date());
  const cache = new Map<LotteryId, CacheEntry>();
  const dataDir = (repository as { dataDir?: string | undefined }).dataDir ?? null;

  async function loadVerified(
    lottery: LotteryId,
  ): Promise<
    | { kind: 'ok'; draws: readonly Draw[]; checkedAt: string }
    | { kind: 'integrity'; lastGood?: CacheEntry }
    | { kind: 'missing' }
    | { kind: 'io' }
  > {
    // Stat barato para decidir se precisa reler (docs/09 §2.3). Fixtures não
    // têm meta.json no diretório raiz → stat null → relê sempre (arquivos
    // pequenos).
    const stat = dataDir === null ? null : await statSnapshotMeta(dataDir, lottery);
    const cached = cache.get(lottery);
    if (stat && cached && cached.sha256 === stat.sha256 && cached.mtimeMs === stat.mtimeMs) {
      return { kind: 'ok', draws: cached.draws, checkedAt: cached.metaCheckedAt };
    }

    const outcome = await repository.read(lottery);
    if (outcome.ok) {
      const entry: CacheEntry = {
        mtimeMs: stat?.mtimeMs ?? 0,
        sha256: outcome.meta.sha256,
        draws: outcome.draws,
        metaCheckedAt: outcome.meta.checkedAt,
        metaFetchedAt: outcome.meta.lastFetchedAt,
      };
      cache.set(lottery, entry);
      return { kind: 'ok', draws: outcome.draws, checkedAt: outcome.meta.checkedAt };
    }
    if (outcome.reason === 'integrity') {
      // Corrida com o escritor (A1): draws.json novo + meta.json antigo dão sha
      // divergente; repita a leitura 1× após 50 ms antes de cair no último bom.
      await sleep(50);
      const retry = await repository.read(lottery);
      if (retry.ok) {
        const entry: CacheEntry = {
          mtimeMs: stat?.mtimeMs ?? 0,
          sha256: retry.meta.sha256,
          draws: retry.draws,
          metaCheckedAt: retry.meta.checkedAt,
          metaFetchedAt: retry.meta.lastFetchedAt,
        };
        cache.set(lottery, entry);
        return { kind: 'ok', draws: retry.draws, checkedAt: retry.meta.checkedAt };
      }
      return { kind: 'integrity', lastGood: cached };
    }
    if (outcome.reason === 'io') {
      // Corrida com o escritor: uma tentativa extra após 50 ms (docs/09 §2.3).
      await sleep(50);
      const retry = await repository.read(lottery);
      if (retry.ok) {
        const entry: CacheEntry = {
          mtimeMs: stat?.mtimeMs ?? 0,
          sha256: retry.meta.sha256,
          draws: retry.draws,
          metaCheckedAt: retry.meta.checkedAt,
          metaFetchedAt: retry.meta.lastFetchedAt,
        };
        cache.set(lottery, entry);
        return { kind: 'ok', draws: retry.draws, checkedAt: retry.meta.checkedAt };
      }
      return { kind: 'io' };
    }
    return { kind: 'missing' };
  }

  return {
    async getLatest(lottery): Promise<DataState<Draw>> {
      const loaded = await loadVerified(lottery);
      if (loaded.kind === 'missing') {
        return { state: 'unavailable', reason: 'snapshot-missing' };
      }
      if (loaded.kind === 'io') {
        return { state: 'unavailable', reason: 'io' };
      }
      if (loaded.kind === 'integrity') {
        const lastGood = loaded.lastGood;
        if (!lastGood || lastGood.draws.length === 0) {
          return { state: 'unavailable', reason: 'integrity' };
        }
        const draws = lastGood.draws;
        const last = draws[draws.length - 1];
        return {
          state: 'stale',
          data: last as Draw,
          snapshot: snapshotInfoFrom(draws, lastGood.metaCheckedAt),
          reason: 'integrity-last-good',
          expectedContest: null,
        };
      }
      const draws = loaded.draws;
      const last = draws[draws.length - 1];
      if (!last) {
        return { state: 'unavailable', reason: 'snapshot-missing' };
      }
      const snapshot = snapshotInfoFrom(draws, loaded.checkedAt);
      const stale = computeStaleReason(last, loaded.checkedAt, now());
      if (stale) {
        return {
          state: 'stale',
          data: last,
          snapshot,
          reason: stale,
          expectedContest: last.nextContest ?? null,
        };
      }
      return { state: 'ok', data: last, snapshot };
    },

    async getByNumber(lottery, contest): Promise<DataState<Draw>> {
      assertInteger(contest, 'contest');
      const loaded = await loadVerified(lottery);
      if (loaded.kind === 'missing') {
        return { state: 'unavailable', reason: 'snapshot-missing' };
      }
      if (loaded.kind === 'io') {
        return { state: 'unavailable', reason: 'io' };
      }
      const draws = loaded.kind === 'ok' ? loaded.draws : (loaded.lastGood?.draws ?? []);
      if (draws.length === 0) {
        return {
          state: 'unavailable',
          reason: loaded.kind === 'integrity' ? 'integrity' : 'snapshot-missing',
        };
      }
      const first = draws[0];
      const last = draws[draws.length - 1];
      if (!first || !last || contest < first.contest || contest > last.contest) {
        return { state: 'not-found', requested: contest, lastContest: last?.contest ?? 0 };
      }
      // Busca por contest (robusta a lacunas em snapshots de fixture):
      const draw = draws.find((d) => d.contest === contest);
      if (!draw) {
        return { state: 'not-found', requested: contest, lastContest: last.contest };
      }
      // Concurso passado NÃO fica desatualizado (docs/09 §2.3). Exceção:
      // parcial há mais de 24 h é stale também em consulta por número.
      const snapshot = snapshotInfoFrom(
        draws,
        loaded.kind === 'ok' ? loaded.checkedAt : (loaded.lastGood?.metaCheckedAt ?? ''),
      );
      if (draw.status === 'parcial' && computeStaleReason(draw, snapshot.checkedAt, now())) {
        return {
          state: 'stale',
          data: draw,
          snapshot,
          reason: 'ingest-overdue',
          expectedContest: draw.nextContest ?? null,
        };
      }
      if (loaded.kind === 'integrity') {
        return {
          state: 'stale',
          data: draw,
          snapshot,
          reason: 'integrity-last-good',
          expectedContest: null,
        };
      }
      return { state: 'ok', data: draw, snapshot };
    },

    async listRange(lottery, page): Promise<DataState<DrawPage>> {
      assertInteger(page, 'page');
      const loaded = await loadVerified(lottery);
      if (loaded.kind === 'missing') {
        return { state: 'unavailable', reason: 'snapshot-missing' };
      }
      if (loaded.kind === 'io') {
        return { state: 'unavailable', reason: 'io' };
      }
      const draws = loaded.kind === 'ok' ? loaded.draws : (loaded.lastGood?.draws ?? []);
      if (draws.length === 0) {
        return {
          state: 'unavailable',
          reason: loaded.kind === 'integrity' ? 'integrity' : 'snapshot-missing',
        };
      }
      const totalDraws = draws.length;
      const totalPages = Math.ceil(totalDraws / PAGE_SIZE);
      if (page < 1 || page > totalPages) {
        return { state: 'not-found', requested: page, lastContest: totalPages };
      }
      // draws em ordem CRESCENTE; a lista é DECRESCENTE (mais recentes primeiro).
      const end = totalDraws - (page - 1) * PAGE_SIZE; // índice exclusivo alto
      const begin = Math.max(end - PAGE_SIZE, 0);
      const items = [];
      for (let i = end - 1; i >= begin; i--) {
        const draw = draws[i];
        if (!draw) continue;
        items.push({
          contest: draw.contest,
          drawDate: draw.drawDate,
          numbers: draw.numbers,
          secondNumbers: draw.secondNumbers,
          trevos: draw.trevos,
          extraLabel: draw.extra?.label ?? null,
          accumulated: draw.accumulated,
          status: draw.status,
          verifiedOfficial: draw.source.verifiedOfficial,
        });
      }
      const pageData: DrawPage = {
        page,
        pageSize: PAGE_SIZE,
        totalPages,
        totalDraws,
        items,
      };
      const snapshot = snapshotInfoFrom(
        draws,
        loaded.kind === 'ok' ? loaded.checkedAt : (loaded.lastGood?.metaCheckedAt ?? ''),
      );
      // p. 1 segue o estado do getLatest; p. > 1 nunca é stale (docs/09 §2.3).
      if (page === 1 && loaded.kind === 'ok') {
        const last = draws[draws.length - 1];
        if (last) {
          const stale = computeStaleReason(last, loaded.checkedAt, now());
          if (stale) {
            return {
              state: 'stale',
              data: pageData,
              snapshot,
              reason: stale,
              expectedContest: last.nextContest ?? null,
            };
          }
        }
      }
      if (loaded.kind === 'integrity') {
        return {
          state: 'stale',
          data: pageData,
          snapshot,
          reason: 'integrity-last-good',
          expectedContest: null,
        };
      }
      return { state: 'ok', data: pageData, snapshot };
    },

    async recentContests(lottery, limit): Promise<number[]> {
      if (!Number.isInteger(limit) || limit < 0) {
        throw new RangeError(`recentContests: limit inválido (${limit})`);
      }
      const loaded = await loadVerified(lottery);
      if (loaded.kind !== 'ok') {
        return [];
      }
      const draws = loaded.draws;
      const result: number[] = [];
      for (let i = draws.length - 1; i >= 0 && result.length < limit; i--) {
        const draw = draws[i];
        if (draw) {
          result.push(draw.contest);
        }
      }
      return result;
    },

    async allContests(lottery): Promise<{ contest: number; drawDate: string }[]> {
      const loaded = await loadVerified(lottery);
      if (loaded.kind !== 'ok') {
        return [];
      }
      return loaded.draws.map((draw) => ({ contest: draw.contest, drawDate: draw.drawDate }));
    },

    async getStatus(lottery): Promise<IngestStatus | undefined> {
      // Leitura tolerante (docs/17 §2.4): sem dataDir (fixture) ou arquivo
      // ausente/corrompido → `undefined`. Nunca lança.
      if (dataDir === null) {
        return undefined;
      }
      return readStatus(dataDir, lottery);
    },
  };
}

function assertInteger(value: number, name: string): void {
  if (!Number.isInteger(value)) {
    throw new RangeError(`service: ${name} deve ser inteiro (bug de quem chamou): ${value}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Composição raiz para PRODUÇÃO (Server Components/route): lê `DATA_DIR`
 * (padrão `./data`) e memoiza o service por caminho. Fixture repo NUNCA
 * passa por aqui.
 */
let productionService: { dir: string; service: DrawService } | null = null;

export function getDrawService(): DrawService {
  const dir = process.env.DATA_DIR ?? './.data';
  if (productionService === null || productionService.dir !== dir) {
    productionService = { dir, service: createDrawService(createDrawRepository(dir)) };
  }
  return productionService.service;
}
