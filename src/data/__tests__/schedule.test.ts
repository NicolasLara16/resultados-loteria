/**
 * Testes do planejador PURO da ingestão (docs/17 §2.2/§2.3, D53/D54; A3).
 *
 * Sem rede e sem I/O: relógio (instante `now`), RNG e status são injetados.
 * - Testes de TABELA parametrizados por `listWithData()` (docs/17 §3.3):
 *   bootstrap, idle (+ verificação diária 09:00 BRT), window (20:00 BRT;
 *   11:00 aos domingos), catch-up (janela perdida / sem `nextDrawDate`) e
 *   partial (30 min; ritmo de catch-up após 48 h).
 * - Testes de PROPRIEDADE (fast-check): full jitter dentro dos limites,
 *   `dueAt` nunca no passado, determinismo e não-mutação das entradas.
 * - Circuit-breaker por host: 5 falhas → open 15 min; 403 → blocked 6 h;
 *   as demais fontes seguem; todos bloqueados → espera o 1º desbloqueio.
 */
import { describe, expect, it } from 'vitest';

import fc from 'fast-check';

import type { Draw, LotteryId } from '../../lotteries/core/types';
import { listWithData } from '../../lotteries/core/registry';
import {
  CATCH_UP_FLOOR_MS,
  CIRCUIT_BLOCKED_MS,
  CIRCUIT_OPEN_MS,
  OUT_WINDOW_RETRY_CAP_MS,
  RETRY_BASE_MS,
  WINDOW_RETRY_CAP_MS,
  brtInstant,
  brtParts,
  catchUpPollMs,
  emptyCircuit,
  hostAvailableAt,
  hostStateAt,
  nextDay,
  planNext,
  recordHostOutcome,
  retryBackoffMs,
  validIsoDate,
  type CircuitMap,
  type PlannerStatus,
} from '../ingest/schedule';

/** Draw mínimo para o planejador (ele não valida schema; campos usados só). */
function fakeDraw(lottery: LotteryId, overrides: Partial<Draw> = {}): Draw {
  return {
    lottery,
    contest: 3084,
    drawDate: '2026-11-10',
    special: false,
    numbers: [6, 14, 22, 30, 31, 37],
    prizes: [],
    accumulated: false,
    status: 'completo',
    source: {
      kind: 'caixa-oficial',
      url: 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena',
      fetchedAt: '2026-11-10T22:00:00-03:00',
      verifiedOfficial: true,
    },
    ...overrides,
  } as unknown as Draw;
}

const rngAlways = (value: number) => () => value;

describe('planNext — tabela de fases (docs/17 §2.2), parametrizado por listWithData()', () => {
  const mods = listWithData();

  it('bootstrap: snapshot vazio → fase bootstrap, dueAt = agora (1 GET de latest)', () => {
    const now = new Date('2026-11-17T15:00:00-03:00');
    for (const mod of mods) {
      const plan = planNext(null, null, now, { rng: rngAlways(0.5) });
      expect(plan.phase).toBe('bootstrap');
      expect(plan.action).toBe('bootstrap');
      expect(plan.dueAt).toBe(now.toISOString());
      void mod;
    }
  });

  it('idle: nextDrawDate futura e verificação diária feita → acorda às 09:00 BRT do dia seguinte', () => {
    const now = new Date('2026-11-17T15:00:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-17T09:00:05-03:00' };
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-19' }), status, now, {
        rng: rngAlways(0.5),
      });
      expect(plan.phase).toBe('idle');
      expect(plan.action).toBe('none');
      expect(plan.dueAt).toBe(brtInstant('2026-11-18', 9, 0).toISOString());
    }
  });

  it('idle: verificação diária ainda não feita hoje → 09:00 BRT de hoje (daily-check)', () => {
    const now = new Date('2026-11-17T07:30:00-03:00');
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-19' }), {}, now, {
        rng: rngAlways(0.5),
      });
      expect(plan.phase).toBe('idle');
      expect(plan.action).toBe('daily-check');
      expect(plan.dueAt).toBe(brtInstant('2026-11-17', 9, 0).toISOString());
    }
  });

  it('idle: dia de nextDrawDate antes da janela → dueAt = abertura da janela (20:00 BRT)', () => {
    const now = new Date('2026-11-17T15:00:00-03:00'); // terça
    const status: PlannerStatus = { lastDailyCheckAt: '2026-11-17T09:00:05-03:00' };
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-17' }), status, now, {
        rng: rngAlways(0.5),
      });
      expect(plan.phase).toBe('idle');
      expect(plan.action).toBe('none');
      expect(plan.dueAt).toBe(brtInstant('2026-11-17', 20, 0).toISOString());
    }
  });

  it('idle no dia: sem verificação diária e agora < 09:00 → acorda às 09:00 (não pula a verificação)', () => {
    const now = new Date('2026-11-17T07:00:00-03:00');
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-17' }), {}, now, {
        rng: rngAlways(0.5),
      });
      expect(plan.phase).toBe('idle');
      expect(plan.action).toBe('daily-check');
      expect(plan.dueAt).toBe(brtInstant('2026-11-17', 9, 0).toISOString());
    }
  });

  it('window: dia e hora da janela (20:00 BRT) → polling a cada 10 min a partir da última tentativa', () => {
    const now = new Date('2026-11-17T20:30:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-17T20:25:00-03:00' };
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-17' }), status, now, {
        rng: rngAlways(0.5),
      });
      expect(plan.phase).toBe('window');
      expect(plan.action).toBe('latest');
      expect(plan.dueAt).toBe(
        new Date(brtInstant('2026-11-17', 20, 25).getTime() + 10 * 60_000).toISOString(),
      );
    }
  });

  it('window sem status (1ª tentativa da janela) → dueAt = agora', () => {
    const now = new Date('2026-11-17T20:05:00-03:00');
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-17' }), null, now, {
        rng: rngAlways(0.5),
      });
      expect(plan.phase).toBe('window');
      expect(plan.dueAt).toBe(now.toISOString());
    }
  });

  it('window aos DOMINGOS abre às 11:00 BRT (docs/09 §4.2)', () => {
    // 2026-11-22 é domingo (22/11/2026).
    expect(brtParts(new Date('2026-11-22T12:00:00-03:00')).weekday).toBe(0);
    const morning = new Date('2026-11-22T09:30:00-03:00');
    const inWindow = new Date('2026-11-22T11:30:00-03:00');
    for (const mod of mods) {
      // Verificação diária ainda não feita às 09:30 → check imediato (agora):
      const unchecked = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-22' }), {}, morning, {
        rng: rngAlways(0.5),
      });
      expect(unchecked.phase).toBe('idle');
      expect(unchecked.action).toBe('daily-check');
      expect(unchecked.dueAt).toBe(morning.toISOString());
      // Verificação diária já feita hoje → acorda na abertura (11:00):
      const before = planNext(
        fakeDraw(mod.id, { nextDrawDate: '2026-11-22' }),
        { lastDailyCheckAt: '2026-11-22T09:00:05-03:00' },
        morning,
        { rng: rngAlways(0.5) },
      );
      expect(before.phase).toBe('idle');
      expect(before.dueAt).toBe(brtInstant('2026-11-22', 11, 0).toISOString());
      const during = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-22' }), {}, inWindow, {
        rng: rngAlways(0.5),
      });
      expect(during.phase).toBe('window');
      expect(during.dueAt).toBe(inWindow.toISOString());
    }
  });

  it('catch-up: janela perdida (nextDrawDate no passado) → catch-up, ritmo 30 min–2 h', () => {
    const now = new Date('2026-11-14T10:00:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-14T09:30:00-03:00' };
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: '2026-11-12' }), status, now, {
        rng: rngAlways(0),
      });
      expect(plan.phase).toBe('catch-up');
      expect(plan.action).toBe('latest');
      expect(plan.dueAt).toBe(
        new Date(brtInstant('2026-11-14', 9, 30).getTime() + CATCH_UP_FLOOR_MS).toISOString(),
      );
    }
  });

  it('catch-up: nextDrawDate ausente no payload → catch-up (regressão C4: nunca trava)', () => {
    const now = new Date('2026-11-14T10:00:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-14T09:30:00-03:00' };
    for (const mod of mods) {
      const plan = planNext(fakeDraw(mod.id, { nextDrawDate: undefined }), status, now, {
        rng: rngAlways(0),
      });
      expect(plan.phase).toBe('catch-up');
      expect(plan.dueAt).toBe(
        new Date(brtInstant('2026-11-14', 9, 30).getTime() + CATCH_UP_FLOOR_MS).toISOString(),
      );
    }
  });

  it('partial: último concurso parcial → refresh-partial a cada 30 min', () => {
    const now = new Date('2026-11-17T21:10:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-17T20:40:00-03:00' };
    for (const mod of mods) {
      const plan = planNext(
        fakeDraw(mod.id, { status: 'parcial', nextDrawDate: '2026-11-19' }),
        status,
        now,
        { rng: rngAlways(0.5) },
      );
      expect(plan.phase).toBe('partial');
      expect(plan.action).toBe('refresh-partial');
      expect(plan.dueAt).toBe(
        new Date(brtInstant('2026-11-17', 20, 40).getTime() + 30 * 60_000).toISOString(),
      );
    }
  });

  it('partial: após 48 h o ritmo cai para o de catch-up (stale (D28) é estado da UI)', () => {
    const now = new Date('2026-11-14T10:00:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-14T09:45:00-03:00' };
    for (const mod of mods) {
      const plan = planNext(
        fakeDraw(mod.id, { status: 'parcial', drawDate: '2026-11-10' }),
        status,
        now,
        { rng: rngAlways(0) },
      );
      expect(plan.phase).toBe('partial');
      expect(plan.action).toBe('refresh-partial');
      // lastPartialRefreshAt ausente → âncora = lastAttempt + 30 min:
      expect(plan.dueAt).toBe(
        new Date(brtInstant('2026-11-14', 9, 45).getTime() + 30 * 60_000).toISOString(),
      );
    }
  });
});

describe('planNext — backoff exponencial com full jitter (docs/17 §2.3)', () => {
  const now = new Date('2026-11-17T15:00:00-03:00');
  const draw = fakeDraw('megasena', { nextDrawDate: '2026-11-19' });

  it('dentro da janela: backoff de 30 min vence o polling de 10 min com 4+ falhas', () => {
    const inWindow = new Date('2026-11-17T20:05:00-03:00');
    const lastAttempt = brtInstant('2026-11-17', 20, 0);
    const status: PlannerStatus = {
      lastAttemptAt: lastAttempt.toISOString(),
      consecutiveFailures: 4,
      windowAttempts: 4,
    };
    // rng = 1 → delay = min(30 min, 2 min × 2^4) = 30 min (cap da janela).
    const plan = planNext(fakeDraw('megasena', { nextDrawDate: '2026-11-17' }), status, inWindow, {
      rng: rngAlways(1),
    });
    expect(plan.phase).toBe('window');
    expect(plan.backoffMs).toBe(WINDOW_RETRY_CAP_MS);
    expect(plan.dueAt).toBe(new Date(lastAttempt.getTime() + WINDOW_RETRY_CAP_MS).toISOString());
  });

  it('catch-up: cap de 2 h; com muitas falhas o delay satura em 2 h', () => {
    const lastAttempt = brtInstant('2026-11-17', 10, 0);
    const now = new Date('2026-11-17T10:05:00-03:00');
    const status: PlannerStatus = {
      lastAttemptAt: lastAttempt.toISOString(),
      consecutiveFailures: 12,
    };
    const plan = planNext(fakeDraw('megasena', { nextDrawDate: undefined }), status, now, {
      rng: rngAlways(1),
    });
    expect(plan.phase).toBe('catch-up');
    expect(plan.backoffMs).toBe(OUT_WINDOW_RETRY_CAP_MS);
    expect(plan.dueAt).toBe(
      new Date(lastAttempt.getTime() + OUT_WINDOW_RETRY_CAP_MS).toISOString(),
    );
  });

  it('6 tentativas da janela → cai no ritmo de catch-up (piso 30 min, cap 2 h)', () => {
    const inWindow = new Date('2026-11-17T21:00:00-03:00');
    const lastAttempt = brtInstant('2026-11-17', 20, 0);
    const status: PlannerStatus = {
      lastAttemptAt: lastAttempt.toISOString(),
      consecutiveFailures: 6,
      windowAttempts: 6,
    };
    const plan = planNext(fakeDraw('megasena', { nextDrawDate: '2026-11-17' }), status, inWindow, {
      rng: rngAlways(1),
    });
    expect(plan.phase).toBe('window');
    expect(plan.dueAt).toBe(
      new Date(
        lastAttempt.getTime() + Math.max(OUT_WINDOW_RETRY_CAP_MS, CATCH_UP_FLOOR_MS),
      ).toISOString(),
    );
  });

  it('catchUpPollMs: n=0 é exatamente 30 min; cresce com falhas até o cap de 2 h', () => {
    expect(catchUpPollMs(0, rngAlways(0.999))).toBe(CATCH_UP_FLOOR_MS);
    expect(catchUpPollMs(0, rngAlways(0))).toBe(CATCH_UP_FLOOR_MS);
    expect(catchUpPollMs(5, rngAlways(1))).toBe(
      Math.round(Math.min(OUT_WINDOW_RETRY_CAP_MS, RETRY_BASE_MS * 32)),
    );
    expect(catchUpPollMs(20, rngAlways(1))).toBe(OUT_WINDOW_RETRY_CAP_MS);
    expect(catchUpPollMs(3, rngAlways(1))).toBe(CATCH_UP_FLOOR_MS); // jitter 16 min < piso 30 min
  });

  it('retryBackoffMs: nunca passa do cap e é 0 com rng = 0', () => {
    expect(retryBackoffMs(5, WINDOW_RETRY_CAP_MS, rngAlways(1))).toBe(WINDOW_RETRY_CAP_MS);
    expect(retryBackoffMs(5, WINDOW_RETRY_CAP_MS, rngAlways(0))).toBe(0);
    expect(retryBackoffMs(1, WINDOW_RETRY_CAP_MS, rngAlways(1))).toBe(2 * RETRY_BASE_MS);
  });

  it('sem falhas (failures = 0), nenhum backoff é aplicado (backoffMs ausente)', () => {
    const plan = planNext(draw, { consecutiveFailures: 0 }, now, { rng: rngAlways(1) });
    expect(plan.backoffMs).toBeUndefined();
  });

  it('falhas sem lastAttemptAt não conseguem ancorar o backoff (usa a fase natural)', () => {
    const plan = planNext(draw, { consecutiveFailures: 3 }, now, { rng: rngAlways(1) });
    expect(plan.backoffMs).toBeUndefined();
    expect(plan.dueAt).toBe(now.toISOString());
  });

  it('429 com Retry-After empurra o dueAt (docs/17 §2.3)', () => {
    const retryAfterAt = brtInstant('2026-11-17', 16, 0).toISOString();
    const plan = planNext(draw, { retryAfterAt }, now, { rng: rngAlways(1) });
    expect(plan.dueAt).toBe(retryAfterAt);
  });
});

describe('circuit-breaker por host (docs/17 §2.3)', () => {
  const now = new Date('2026-11-17T15:00:00-03:00');
  const host1 = 'servicebus2.caixa.gov.br';
  const host2 = 'api.guidi.dev.br';

  it('4 falhas de rede NÃO abrem o circuito; a 5ª abre por 15 min', () => {
    let circuit: CircuitMap = emptyCircuit();
    for (let i = 0; i < 4; i++) {
      circuit = recordHostOutcome(circuit, host1, 'network', now);
      expect(hostStateAt(circuit, host1, now)).toBe('closed');
    }
    circuit = recordHostOutcome(circuit, host1, 'http-5xx', now);
    expect(hostStateAt(circuit, host1, now)).toBe('open');
    expect(hostAvailableAt(circuit, host1, now)).toBe(false);
    // as OUTRAS fontes seguem (docs/17 §2.3):
    expect(hostAvailableAt(circuit, host2, now)).toBe(true);
    // após 15 min → half-open (1 GET de prova):
    const after = new Date(now.getTime() + CIRCUIT_OPEN_MS);
    expect(hostStateAt(circuit, host1, after)).toBe('half-open');
    expect(hostAvailableAt(circuit, host1, after)).toBe(true);
  });

  it('403/captcha (blocked) abre por 6 h IMEDIATAMENTE, sem contar limite', () => {
    const circuit = recordHostOutcome(emptyCircuit(), host1, 'blocked', now);
    expect(hostStateAt(circuit, host1, now)).toBe('blocked');
    expect(hostAvailableAt(circuit, host1, now)).toBe(false);
    const after15min = new Date(now.getTime() + 15 * 60_000);
    expect(hostAvailableAt(circuit, host1, after15min)).toBe(false); // 15 min NÃO desbloqueiam
    const after6h = new Date(now.getTime() + CIRCUIT_BLOCKED_MS);
    expect(hostStateAt(circuit, host1, after6h)).toBe('half-open');
  });

  it('sucesso zera falhas e fecha o circuito; 4xx (fora 403) não alimenta o circuito', () => {
    let circuit = recordHostOutcome(emptyCircuit(), host1, 'network', now);
    circuit = recordHostOutcome(circuit, host1, 'http-4xx', now);
    expect(circuit[host1]?.failures).toBe(1);
    circuit = recordHostOutcome(circuit, host1, 'ok', now);
    expect(circuit[host1]).toEqual({ failures: 0, state: 'closed', openUntil: null });
  });

  it('half-open que falha volta a abrir; half-open que sucede fecha', () => {
    let circuit = emptyCircuit();
    for (let i = 0; i < 5; i++) {
      circuit = recordHostOutcome(circuit, host1, 'timeout', now);
    }
    const after = new Date(now.getTime() + CIRCUIT_OPEN_MS);
    circuit = recordHostOutcome(circuit, host1, 'network', after);
    expect(hostStateAt(circuit, host1, after)).toBe('open');
    const after2 = new Date(after.getTime() + CIRCUIT_OPEN_MS);
    circuit = recordHostOutcome(circuit, host1, 'ok', after2);
    expect(hostStateAt(circuit, host1, after2)).toBe('closed');
  });

  it('TODOS os hosts bloqueados → dueAt espera o PRIMEIRO desbloqueio; parcial bloqueado não atrasa', () => {
    let all: CircuitMap = emptyCircuit();
    for (const host of [
      'servicebus2.caixa.gov.br',
      'servicebus3.caixa.gov.br',
      'loteriascaixa-api.herokuapp.com',
      'api.guidi.dev.br',
    ]) {
      all = recordHostOutcome(all, host, 'blocked', now);
    }
    const draw = fakeDraw('megasena', { nextDrawDate: '2026-11-19' });
    const plan = planNext(draw, { circuit: all }, now, { rng: rngAlways(0.5) });
    const expected = new Date(now.getTime() + CIRCUIT_BLOCKED_MS);
    expect(new Date(plan.dueAt).getTime()).toBeGreaterThanOrEqual(expected.getTime() - 1000);
    expect(new Date(plan.dueAt).getTime()).toBeLessThanOrEqual(expected.getTime() + 1000);

    const partial: CircuitMap = recordHostOutcome(emptyCircuit(), host1, 'blocked', now);
    const planPartial = planNext(draw, { circuit: partial }, now, { rng: rngAlways(0.5) });
    expect(planPartial.dueAt).toBe(now.toISOString()); // as demais fontes seguem
  });
});

describe('planNext — propriedades (fast-check)', () => {
  const base = new Date('2026-11-17T12:00:00-03:00').getTime();
  const minutes = fc.integer({ min: -10_000, max: 10_000 }); // ± ~7 dias
  const failuresArb = fc.integer({ min: 0, max: 12 });
  const rngArb = fc.double({ min: 0, max: 1, noNaN: true });
  const drawArb = fc.record({
    nextDrawOffsetDays: fc.integer({ min: -5, max: 5 }),
    hasNextDrawDate: fc.boolean(),
    parcial: fc.boolean(),
  });

  it('PROPRIEDADE: dueAt nunca está no passado e a fase é sempre válida', () => {
    fc.assert(
      fc.property(minutes, failuresArb, rngArb, drawArb, (offsetMin, failures, rngVal, shape) => {
        const now = new Date(base + offsetMin * 60_000);
        const nextDrawDate = shape.hasNextDrawDate
          ? nextDay(
              new Date(now.getTime() + shape.nextDrawOffsetDays * 86_400_000)
                .toISOString()
                .slice(0, 10),
            )
          : undefined;
        const draw = fakeDraw('megasena', {
          nextDrawDate,
          status: shape.parcial ? 'parcial' : 'completo',
        });
        const status: PlannerStatus = {
          lastAttemptAt: new Date(now.getTime() - 15 * 60_000).toISOString(),
          consecutiveFailures: failures,
          windowAttempts: failures,
        };
        const plan = planNext(draw, status, now, { rng: () => rngVal });
        expect(['bootstrap', 'idle', 'window', 'catch-up', 'partial']).toContain(plan.phase);
        expect(['bootstrap', 'latest', 'refresh-partial', 'daily-check', 'none']).toContain(
          plan.action,
        );
        expect(new Date(plan.dueAt).getTime()).toBeGreaterThanOrEqual(now.getTime());
        if (failures > 0) {
          expect(plan.backoffMs).toBeDefined();
          expect(plan.backoffMs).toBeLessThanOrEqual(OUT_WINDOW_RETRY_CAP_MS);
        } else {
          expect(plan.backoffMs).toBeUndefined();
        }
      }),
    );
  });

  it('PROPRIEDADE: determinismo com RNG fixo e não-mutação das entradas', () => {
    fc.assert(
      fc.property(minutes, failuresArb, rngArb, drawArb, (offsetMin, failures, rngVal, shape) => {
        const now = new Date(base + offsetMin * 60_000);
        const draw = fakeDraw('megasena', {
          nextDrawDate: shape.hasNextDrawDate
            ? nextDay(
                new Date(now.getTime() + shape.nextDrawOffsetDays * 86_400_000)
                  .toISOString()
                  .slice(0, 10),
              )
            : undefined,
        });
        const status: PlannerStatus = {
          lastAttemptAt: new Date(now.getTime() - 15 * 60_000).toISOString(),
          consecutiveFailures: failures,
          windowAttempts: failures,
        };
        const drawBefore = JSON.stringify(draw);
        const statusBefore = JSON.stringify(status);
        const a = planNext(draw, status, now, { rng: () => rngVal });
        const b = planNext(draw, status, now, { rng: () => rngVal });
        expect(a).toEqual(b);
        expect(JSON.stringify(draw)).toBe(drawBefore);
        expect(JSON.stringify(status)).toBe(statusBefore);
      }),
    );
  });

  it('PROPRIEDADE: full jitter dentro dos limites [0, cap] e do piso do catch-up', () => {
    fc.assert(
      fc.property(failuresArb, rngArb, (failures, rngVal) => {
        const windowDelay = retryBackoffMs(failures, WINDOW_RETRY_CAP_MS, () => rngVal);
        expect(windowDelay).toBeGreaterThanOrEqual(0);
        expect(windowDelay).toBeLessThanOrEqual(
          Math.min(WINDOW_RETRY_CAP_MS, RETRY_BASE_MS * 2 ** failures),
        );
        const outDelay = retryBackoffMs(failures, OUT_WINDOW_RETRY_CAP_MS, () => rngVal);
        expect(outDelay).toBeLessThanOrEqual(
          Math.min(OUT_WINDOW_RETRY_CAP_MS, RETRY_BASE_MS * 2 ** failures),
        );
        const poll = catchUpPollMs(failures, () => rngVal);
        expect(poll).toBeGreaterThanOrEqual(CATCH_UP_FLOOR_MS);
        expect(poll).toBeLessThanOrEqual(
          Math.max(
            CATCH_UP_FLOOR_MS,
            Math.min(OUT_WINDOW_RETRY_CAP_MS, RETRY_BASE_MS * 2 ** failures),
          ),
        );
      }),
    );
  });
});

describe('utilidades de tempo BRT (America/Sao_Paulo, D28/P7)', () => {
  it('brtParts separa data/hora/minuto/weekday no fuso de Brasília', () => {
    const parts = brtParts(new Date('2026-11-18T01:30:00Z')); // 22:30 de 17/11 em BRT
    expect(parts).toEqual({ date: '2026-11-17', hour: 22, minute: 30, weekday: 2 });
  });

  it('brtInstant é a inversão exata (UTC−3 fixo, sem horário de verão desde 2019)', () => {
    const inst = brtInstant('2026-11-17', 20, 0);
    expect(inst.toISOString()).toBe('2026-11-17T23:00:00.000Z');
    expect(brtParts(inst).hour).toBe(20);
  });

  it('nextDay soma 1 dia em UTC (inclui virada de mês)', () => {
    expect(nextDay('2026-11-17')).toBe('2026-11-18');
    expect(nextDay('2026-11-30')).toBe('2026-12-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29'); // 2028 é bissexto
  });
});

describe('planNext — revisão adm-eng (A3): casos de borda', () => {
  const rng = { rng: rngAlways(0.5) };

  it('parcial NÃO bloqueia o próximo concurso: janela do nextDrawDate aberta/perdida → latest', () => {
    const draw = fakeDraw('megasena', {
      status: 'parcial',
      drawDate: '2026-11-17',
      nextDrawDate: '2026-11-19',
    });
    const antes = planNext(draw, {}, new Date('2026-11-18T12:00:00-03:00'), rng);
    expect(antes.action).toBe('refresh-partial');
    const naJanela = planNext(draw, {}, new Date('2026-11-19T20:30:00-03:00'), rng);
    expect(naJanela.phase).toBe('partial');
    expect(naJanela.action).toBe('latest');
    const depois = planNext(draw, {}, new Date('2026-11-21T08:00:00-03:00'), rng);
    expect(depois.action).toBe('latest');
  });

  it('relógio atrasado (lastAttemptAt no futuro) não faz o planejador dormir horas', () => {
    const now = new Date('2026-11-17T20:30:00-03:00');
    const status: PlannerStatus = { lastAttemptAt: '2026-11-18T03:00:00-03:00' };
    const plan = planNext(fakeDraw('megasena', { nextDrawDate: '2026-11-17' }), status, now, rng);
    expect(plan.phase).toBe('window');
    expect(plan.dueAt).toBe(new Date(now.getTime() + 10 * 60_000).toISOString());
  });

  it('nextDrawDate malformada ou inexistente (2026-02-30) → catch-up, nunca trava', () => {
    expect(validIsoDate('2026-02-30')).toBeNull();
    expect(validIsoDate('17/11/2026')).toBeNull();
    expect(validIsoDate('2026-11-17')).toBe('2026-11-17');
    for (const nextDrawDate of ['2026-02-30', '17/11/2026', '']) {
      const plan = planNext(
        fakeDraw('megasena', { nextDrawDate }),
        {},
        new Date('2026-11-17T10:00:00-03:00'),
        rng,
      );
      expect(plan.phase).toBe('catch-up');
      expect(plan.action).toBe('latest');
    }
  });

  it('janela: polls sem falha não esgotam o limite de 6 (windowAttempts conta só falhas)', () => {
    const now = new Date('2026-11-17T21:10:00-03:00');
    const status: PlannerStatus = {
      lastAttemptAt: '2026-11-17T21:05:00-03:00',
      consecutiveFailures: 0,
      windowAttempts: 7,
    };
    const plan = planNext(fakeDraw('megasena', { nextDrawDate: '2026-11-17' }), status, now, rng);
    expect(plan.phase).toBe('window');
    expect(plan.dueAt).toBe(new Date('2026-11-17T21:15:00-03:00').toISOString());
  });

  it('virada de ano: 31/12 antes da janela de 01/01 é idle; 02/01 sem concurso novo é catch-up', () => {
    const draw = fakeDraw('megasena', { nextDrawDate: '2027-01-01' });
    const idle = planNext(
      draw,
      { lastDailyCheckAt: '2026-12-31T09:00:00-03:00' },
      new Date('2026-12-31T23:30:00-03:00'),
      rng,
    );
    expect(idle.phase).toBe('idle');
    expect(idle.dueAt).toBe(brtInstant('2027-01-01', 9, 0).toISOString());
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    const late = planNext(draw, {}, new Date('2027-01-02T08:00:00-03:00'), rng);
    expect(late.phase).toBe('catch-up');
  });

  it('todos os hosts com circuito ABERTO (15 min) também esperam o 1º a reabrir', () => {
    const now = new Date('2026-11-17T15:00:00-03:00');
    let all: CircuitMap = emptyCircuit();
    for (const host of [
      'servicebus2.caixa.gov.br',
      'servicebus3.caixa.gov.br',
      'loteriascaixa-api.herokuapp.com',
      'api.guidi.dev.br',
    ]) {
      for (let i = 0; i < 5; i++) all = recordHostOutcome(all, host, 'network', now);
    }
    const plan = planNext(
      fakeDraw('megasena', { nextDrawDate: undefined }),
      { circuit: all },
      now,
      rng,
    );
    expect(plan.dueAt).toBe(new Date(now.getTime() + CIRCUIT_OPEN_MS).toISOString());
  });
});
