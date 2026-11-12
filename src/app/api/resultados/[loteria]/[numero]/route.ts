/**
 * `GET /api/resultados/[loteria]/[numero]` (docs/09 §3, D29) — rota FINA sobre
 * o `DrawService`. Uma das duas únicas rotas de API (a outra é `/api/health`).
 *
 * - `loteria`: id canônico EXATO via `getById` com `enabled` (não aceita slug
 *   nem variações) → 404 `lottery-not-found` (R2);
 * - `numero`: `^[1-9][0-9]{0,5}$` OU o literal `ultimo` → 400 `invalid-contest`;
 * - concurso acima do último → 404 `contest-not-found` (com `lastContest`);
 * - sem dado → 503 `unavailable` + `Retry-After: 300` (`no-store`);
 * - privacidade (P1): a URL/resposta NUNCA contêm aposta; sem CORS;
 *   `Cache-Control` varia por estado (§3.3).
 */

import type { NextRequest } from 'next/server';
import type { Draw } from '@/lotteries/core/types';
import type { DataState } from '@/data/types';
import { getDrawService } from '@/data/service';
import { getLottery, getById } from '@/lotteries/core/registry';

export const API_VERSION = 1;

const CONTEST_RE = /^[1-9][0-9]{0,5}$/;

interface ApiError {
  apiVersion: number;
  error: { code: string; message: string; lastContest?: number };
}

interface ApiSuccess {
  apiVersion: number;
  state: 'ok' | 'stale';
  stale: {
    reason: 'ingest-overdue' | 'integrity-last-good';
    expectedContest: number | null;
  } | null;
  draw: Draw;
  snapshot: { lastContest: number; checkedAt: string };
}

function headers(): Headers {
  const h = new Headers();
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return h;
}

function jsonError(status: number, code: string, message: string, lastContest?: number): Response {
  const body: ApiError = {
    apiVersion: API_VERSION,
    error: lastContest === undefined ? { code, message } : { code, message, lastContest },
  };
  const h = headers();
  // §3.3: invalid-contest → no-store; lottery/contest-not-found → cache 60.
  h.set('Cache-Control', code === 'invalid-contest' ? 'no-store' : 'public, max-age=60');
  if (status === 503) {
    h.set('Cache-Control', 'no-store');
    h.set('Retry-After', '300');
  }
  return new Response(JSON.stringify(body), { status, headers: h });
}

function cacheControlFor(draw: Draw | undefined, isLatest: boolean): string {
  if (draw === undefined) {
    return 'public, max-age=60';
  }
  if (isLatest) {
    return 'public, max-age=60, s-maxage=120';
  }
  if (draw.status === 'completo' && draw.source.verifiedOfficial) {
    return 'public, max-age=3600, s-maxage=86400';
  }
  return 'public, max-age=60, s-maxage=60';
}

function jsonState(state: DataState<Draw>, isLatest: boolean): Response {
  const h = headers();
  if (state.state === 'unavailable') {
    h.set('Cache-Control', 'no-store');
    h.set('Retry-After', '300');
    const body: ApiError = {
      apiVersion: API_VERSION,
      error: {
        code: 'unavailable',
        message: 'Resultados temporariamente indisponíveis. Tente novamente mais tarde.',
      },
    };
    return new Response(JSON.stringify(body), { status: 503, headers: h });
  }
  if (state.state === 'not-found') {
    // Inalcançável por esta rota (not-found é tratado antes), mas mantido por
    // segurança de tipos — responde como 404 de concurso.
    return jsonError(404, 'contest-not-found', 'Concurso não encontrado.', state.lastContest);
  }
  h.set('Cache-Control', cacheControlFor(state.data, isLatest));
  const body: ApiSuccess = {
    apiVersion: API_VERSION,
    state: state.state,
    stale:
      state.state === 'stale'
        ? { reason: state.reason, expectedContest: state.expectedContest }
        : null,
    draw: state.data,
    snapshot: { lastContest: state.snapshot.lastContest, checkedAt: state.snapshot.checkedAt },
  };
  return new Response(JSON.stringify(body), { status: 200, headers: h });
}

async function handle(
  request: NextRequest,
  context: { params: Promise<{ loteria: string; numero: string }> },
): Promise<Response> {
  const { loteria, numero } = await context.params;

  // Id canônico exato, com módulo habilitado (docs/09 §3.1):
  const lotteryModule = getById(loteria);
  if (!lotteryModule || !lotteryModule.enabled || !getLottery(lotteryModule.slug)) {
    return jsonError(404, 'lottery-not-found', 'Modalidade não encontrada.');
  }

  if (!CONTEST_RE.test(numero) && numero !== 'ultimo') {
    return jsonError(400, 'invalid-contest', 'Número de concurso inválido.');
  }

  const service = getDrawService();
  const isLatest = numero === 'ultimo';
  let state: DataState<Draw>;
  if (isLatest) {
    state = await service.getLatest(lotteryModule.id);
  } else {
    const contest = Number(numero);
    const drawState = await service.getByNumber(lotteryModule.id, contest);
    if (drawState.state === 'not-found') {
      return jsonError(404, 'contest-not-found', 'Concurso não encontrado.', drawState.lastContest);
    }
    state = drawState;
    if (state.state === 'unavailable') {
      return jsonState(state, isLatest);
    }
  }
  return jsonState(state, isLatest);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ loteria: string; numero: string }> },
): Promise<Response> {
  return handle(request, context);
}

export async function HEAD(
  request: NextRequest,
  context: { params: Promise<{ loteria: string; numero: string }> },
): Promise<Response> {
  const response = await handle(request, context);
  return new Response(null, { status: response.status, headers: response.headers });
}
