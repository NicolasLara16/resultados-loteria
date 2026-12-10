/**
 * `GET /api/health` (docs/00 §7; docs/17 §2.4, D55; A4 + revisão do
 * adm-eng) — resumo do estado dos dados por modalidade, SEM segredos e SEM
 * detalhes internos: nenhum host, caminho, URL, erro cru ou dado de aposta
 * aparece aqui.
 *
 * - Modalidades: só as HABILITADAS (`listEnabled()`; revisão do adm-eng —
 *   não expor ids de modalidades desabilitadas);
 * - Por modalidade: `ok` | `stale` | `failing` | `unknown` (docs/17 §2.4):
 *   `failing`/`blocked` no status da ingestão → `failing`; senão o estado
 *   do snapshot (`ok`/`stale`); sem snapshot → `unknown` (nunca dado
 *   fictício);
 * - Memo em processo de 5 s (revisão do adm-eng: evita ~4 leituras + parse
 *   Zod por request); relógio/TTL injetáveis para os testes;
 * - O healthcheck do container NUNCA é derrubado por falha da fonte
 *   (docs/17 §2.4): sempre 200; `status: 'degraded'` apenas sinaliza
 *   (`stale` = ingestão atrasada, docs/00 §7);
 * - Cabeçalhos sem cache (`Cache-Control: no-store`).
 */

import type { DrawService } from '@/data/types';
import { getDrawService } from '@/data/service';
import { listEnabled } from '@/lotteries/core/registry';

export const dynamic = 'force-dynamic';

export type HealthPerLottery = 'ok' | 'stale' | 'failing' | 'unknown';

export interface HealthBody {
  status: 'ok' | 'degraded';
  data: Record<string, HealthPerLottery>;
  time: string;
  /**
   * E1 (Fase 05): identificação de release da IMAGEM (`GIT_SHA`/`BUILD_DATE`
   * via Dockerfile ENV/labels OCI). `null` fora da imagem (dev/testes). Não é
   * sensível: hash público do commit e data UTC do build (correlação
   * release × resultado, docs/24). Nunca expõe caminho/host/segredo.
   */
  release: { gitSha: string; buildDate: string } | null;
}

/** Memo em processo (revisão adm-eng): TTL de 5 s em produção. */
export const HEALTH_MEMO_TTL_MS = 5_000;

export interface HealthHandlerOptions {
  /** SOMENTE TESTES: service injetado (o padrão usa `getDrawService()`). */
  service?: DrawService;
  /** SOMENTE TESTES: relógio injetável (memo). */
  now?: () => Date;
  /** SOMENTE TESTES: TTL do memo. */
  ttlMs?: number;
}

/**
 * Fábrica do handler: permite injetar service/relógio/TTL nos testes e isola
 * o memo por instância. O `GET` de produção usa a própria instância-módulo,
 * cujo memo vive no processo (revisão adm-eng).
 */
export function createHealthHandler(options: HealthHandlerOptions = {}): () => Promise<Response> {
  const now = options.now ?? (() => new Date());
  const ttlMs = options.ttlMs ?? HEALTH_MEMO_TTL_MS;
  let memo: { expiresAtMs: number; body: HealthBody } | null = null;

  return async function GET(): Promise<Response> {
    const nowMs = now().getTime();
    if (memo !== null && nowMs < memo.expiresAtMs) {
      return Response.json(memo.body, { headers: { 'Cache-Control': 'no-store' } });
    }
    const service = options.service ?? getDrawService();
    const data: Record<string, HealthPerLottery> = {};
    let degraded = false;
    for (const mod of listEnabled()) {
      const status = await service.getStatus(mod.id);
      if (status !== undefined && (status.health === 'failing' || status.health === 'blocked')) {
        data[mod.id] = 'failing';
        degraded = true;
        continue;
      }
      const latest = await service.getLatest(mod.id);
      if (latest.state === 'ok') {
        data[mod.id] = 'ok';
      } else if (latest.state === 'stale') {
        data[mod.id] = 'stale'; // ingestão atrasada além do esperado (docs/00 §7)
        degraded = true;
      } else {
        data[mod.id] = 'unknown'; // sem snapshot válido; nunca dado fictício
      }
    }
    const body: HealthBody = {
      status: degraded ? 'degraded' : 'ok',
      data,
      time: new Date(nowMs).toISOString(),
      release:
        process.env.GIT_SHA && process.env.BUILD_DATE
          ? { gitSha: process.env.GIT_SHA, buildDate: process.env.BUILD_DATE }
          : null,
    };
    memo = { expiresAtMs: nowMs + ttlMs, body };
    return Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
  };
}

export const GET = createHealthHandler();
