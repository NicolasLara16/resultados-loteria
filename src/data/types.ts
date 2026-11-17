/**
 * Contratos de dados da Fase 02 (docs/09 §2.2 e §4.4; decisões D28/D29).
 *
 * SOMENTE TIPOS — nenhuma implementação vive aqui (L1). Camadas (docs/09 §2.1):
 * - `DrawStore` (escrita) e `DrawRepository` (leitura) são server/CLI;
 * - `DrawService` (`import 'server-only'`) serve as páginas e a API;
 * - Client Components NUNCA importam `src/data/**` (boundaries do lint).
 *
 * Import relativo (sem `@/`): este módulo é alcançável pela CLI (docs/09 §2.1).
 */

import type { Draw, LotteryId } from '../lotteries/core/types';
import type { IngestStatus } from './ingest/status';

/**
 * Motivos de indisponibilidade (docs/09 §2.2). Nenhum estado carrega dado
 * fabricado — sem dado válido é `unavailable` ou `not-found` (D28).
 */
export type UnavailableReason =
  /** Volume vazio (antes do backfill; build do Docker sem dados, D28). */
  | 'snapshot-missing'
  /** sha256/schema/consistência falhou e não há último snapshot bom em memória. */
  | 'integrity'
  /** Erro de leitura. */
  | 'io';

/** Info do snapshot para navegação e regra de desatualização (docs/09 §2.2). */
export interface SnapshotInfo {
  /** Navegação: prev = contest > firstContest ? contest − 1 : null. */
  firstContest: number;
  /** Navegação: next = contest < lastContest ? contest + 1 : null (sem lacunas, docs/09 §1.3). */
  lastContest: number;
  count: number;
  /** `fetchedAt` do concurso mais recente (ISO 8601 com fuso). */
  fetchedAt: string;
  /** Última execução bem-sucedida da ingestão (`meta.json`), base do estado `stale`. */
  checkedAt: string;
}

/**
 * Os 4 estados do contrato (docs/09 §2.2/§2.3). Nenhum carrega dado fabricado.
 * - `ok`: snapshot íntegro e em dia;
 * - `stale`: íntegro, porém desatualizado (aviso datado na UI, D10);
 * - `not-found`: concurso/página inexistente → 404 real;
 * - `unavailable`: sem dado → página 200 `noindex`, nunca 404.
 */
export type DataState<T> =
  | { state: 'ok'; data: T; snapshot: SnapshotInfo }
  | {
      state: 'stale';
      data: T;
      snapshot: SnapshotInfo;
      /** `ingest-overdue`: passou da janela sem concurso novo; `integrity-last-good`: último bom em memória. */
      reason: 'ingest-overdue' | 'integrity-last-good';
      /** Concurso esperado (`nextContest`), ou `null` se não houver. */
      expectedContest: number | null;
    }
  | { state: 'not-found'; requested: number; lastContest: number }
  | { state: 'unavailable'; reason: UnavailableReason };

/** Item de lista do histórico (docs/09 §2.2; docs/12 §1: campos das 8 modalidades). */
export interface DrawSummary {
  contest: number;
  /** `YYYY-MM-DD` (D27). */
  drawDate: string;
  numbers: number[];
  /** Dupla Sena: dezenas do 2º sorteio (docs/12 §1). */
  secondNumbers?: number[];
  /** +Milionária: trevos sorteados (docs/12 §1). */
  trevos?: number[];
  /** Timemania/Dia de Sorte: rótulo do extra (docs/12 §1). */
  extraLabel?: string | null;
  accumulated: boolean;
  status: 'parcial' | 'completo';
  verifiedOfficial: boolean;
}

/** Página do histórico (docs/09 §2.2). `pageSize` fixo em 20 (URLs canônicas). */
export interface DrawPage {
  /** 1 = mais recentes. */
  page: number;
  pageSize: 20;
  totalPages: number;
  totalDraws: number;
  /** Ordem DECRESCENTE de `contest`. */
  items: DrawSummary[];
}

/**
 * Manifesto do snapshot (`meta.json`, docs/09 §4.4). É ele que dá `sha256`,
 * contagens e `checkedAt` para a verificação na leitura (D23).
 */
export interface SnapshotManifest {
  schemaVersion: number;
  lottery: LotteryId;
  /** Hex do sha256 de `draws.json` (bytes exatos gravados). */
  sha256: string;
  count: number;
  firstContest: number;
  lastContest: number;
  /** `fetchedAt` do concurso mais novo. */
  lastFetchedAt: string;
  /** Última execução de ingestão SEM erro. */
  checkedAt: string;
  partialContests: number[];
  unverifiedContests: number[];
  generator: { cli: string; schema: number };
}

/** Leitura e VERIFICAÇÃO do snapshot (server/CLI; escrita é do `DrawStore`). */
export interface DrawRepository {
  /** Lê e VERIFICA (sha256 do manifesto + schema + consistência; D23). */
  read(
    lottery: LotteryId,
  ): Promise<
    | { ok: true; draws: readonly Draw[]; meta: SnapshotManifest }
    | { ok: false; reason: UnavailableReason }
  >;
}

/** Estados para páginas e API (server-only na implementação, docs/09 §2.1). */
export interface DrawService {
  getLatest(lottery: LotteryId): Promise<DataState<Draw>>;
  getByNumber(lottery: LotteryId, contest: number): Promise<DataState<Draw>>;
  listRange(lottery: LotteryId, page: number): Promise<DataState<DrawPage>>;
  /** Para `generateStaticParams`: os N mais recentes ([] se indisponível; nunca lança). */
  recentContests(lottery: LotteryId, limit: number): Promise<number[]>;
  /** Para `sitemap.ts`: todos os concursos existentes ([] se indisponível). */
  allContests(lottery: LotteryId): Promise<{ contest: number; drawDate: string }[]>;
  /**
   * Status da última ingestão (docs/17 §2.4, D55): lê e valida
   * `DATA_DIR/<lottery>/status.json` por Zod. `undefined` quando ausente ou
   * inválido — nunca lança e nunca inventa (tolerante; um status ruim não
   * derruba a UI).
   */
  getStatus(lottery: LotteryId): Promise<IngestStatus | undefined>;
}
