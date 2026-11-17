import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { UpdateStatus, resolverIndicador } from '../UpdateStatus';
import type { IngestStatus } from '@/data/ingest/status';

/**
 * Testes do UpdateStatus (docs/17 §3.2 + docs/19 §1.3 + docs/18 §7.4).
 * Os carimbos são ISO sintéticos FIXOS (nada de relógio — o carimbo do
 * componente vem do status/snapshot, nunca de `new Date`, P7).
 */

const CARIMBO = '2026-11-17T20:10:05-03:00';

/** Status sintético no formato do schema (docs/17 §2.4), 1 campo por vez. */
function statusFake(over: Partial<IngestStatus>): IngestStatus {
  return {
    schemaVersion: 1,
    lottery: 'megasena',
    lastAttemptAt: CARIMBO,
    lastSuccessAt: CARIMBO,
    lastNewContestAt: CARIMBO,
    lastContest: 3084,
    phase: 'idle',
    health: 'ok',
    errorClass: null,
    consecutiveFailures: 0,
    windowAttempts: 0,
    nextAttemptAt: null,
    lastDailyCheckAt: null,
    lastPartialRefreshAt: null,
    retryAfterAt: null,
    circuit: {},
    updatedAt: CARIMBO,
    ...over,
  };
}

function markup(props: Parameters<typeof UpdateStatus>[0]) {
  return renderToStaticMarkup(<UpdateStatus {...props} />).replace(/<!--[\s\S]*?-->/g, '');
}

describe('resolverIndicador — os 4 selos oficiais (docs/19 §1.3)', () => {
  it('1. Em dia: health ok, dado ok, phase idle (success)', () => {
    const r = resolverIndicador({ status: statusFake({}), dataState: 'ok' });
    expect(r.selo?.texto).toBe('Em dia');
    expect(r.selo?.tone).toBe('success');
    expect(r.selo?.fonteIndisponivel).toBe(false);
    expect(r.carimbo).toBe(CARIMBO);
  });

  it('2. Aguardando o resultado do concurso N: janela aberta (phase window)', () => {
    const r = resolverIndicador({
      status: statusFake({ phase: 'window' }),
      dataState: 'ok',
    });
    expect(r.selo?.texto).toBe('Aguardando o resultado do concurso 3085');
    expect(r.selo?.tone).toBe('accent');
    expect(r.carimbo).toBe(CARIMBO);
  });

  it('2b. Aguardando também no stale por data (ingest-overdue), com expectedContest', () => {
    const r = resolverIndicador({
      status: statusFake({}),
      dataState: 'stale',
      reason: 'ingest-overdue',
      expectedContest: 3085,
    });
    expect(r.selo?.texto).toBe('Aguardando o resultado do concurso 3085');
    expect(r.selo?.fonteIndisponivel).toBe(false);
  });

  it('3. Fonte indisponível — exibindo o último resultado válido (failing/blocked)', () => {
    for (const health of ['failing', 'blocked'] as const) {
      const r = resolverIndicador({
        status: statusFake({ health, errorClass: 'network', consecutiveFailures: 3 }),
        dataState: 'ok',
      });
      expect(r.selo?.texto).toBe('Fonte indisponível — exibindo o último resultado válido');
      expect(r.selo?.tone).toBe('warning');
      // Matriz docs/19 §1.3: o StaleBanner entra em modo `contexto`.
      expect(r.selo?.fonteIndisponivel).toBe(true);
      // Carimbo = último SUCESSO real, não a última tentativa.
      expect(r.carimbo).toBe(CARIMBO);
    }
  });

  it('3b. Fonte indisponível também no stale por integridade (integrity-last-good)', () => {
    const r = resolverIndicador({
      status: null,
      dataState: 'stale',
      reason: 'integrity-last-good',
      expectedContest: 3085,
    });
    expect(r.selo?.texto).toBe('Fonte indisponível — exibindo o último resultado válido');
    expect(r.selo?.fonteIndisponivel).toBe(true);
    expect(r.carimbo).toBeNull(); // sem status: sem carimbo
  });

  it('4. Sem dados ainda (unavailable); carimbo só com lastAttemptAt', () => {
    const r1 = resolverIndicador({
      status: statusFake({ lastAttemptAt: null }),
      dataState: 'unavailable',
    });
    expect(r1.selo?.texto).toBe('Sem dados ainda');
    expect(r1.selo?.tone).toBe('neutral');
    expect(r1.carimbo).toBeNull(); // sem tentativa: sem carimbo

    const r2 = resolverIndicador({
      status: statusFake({ lastSuccessAt: null, lastAttemptAt: CARIMBO }),
      dataState: 'unavailable',
    });
    expect(r2.selo?.texto).toBe('Sem dados ainda');
    expect(r2.carimbo).toBe(CARIMBO); // única data permitida no unavailable
  });

  it('isolamento: status de outra modalidade nunca vaza (campo lottery ignorado)', () => {
    const r = resolverIndicador({
      status: statusFake({ lottery: 'quina', lastContest: 7164, phase: 'window' }),
      dataState: 'stale',
      reason: 'ingest-overdue',
      expectedContest: 3085,
    });
    // O N vem do expectedContest da PÁGINA, não do status alheio.
    expect(r.selo?.texto).toBe('Aguardando o resultado do concurso 3085');
  });
});

describe('UpdateStatus (render, docs/19 §1.3 item 1)', () => {
  it('Em dia: role=status, selo + carimbo "Atualizado em DD/MM/AAAA às HH:MM (horário de Brasília)"', () => {
    const html = markup({ status: statusFake({}), dataState: 'ok' });
    expect(html).toContain('role="status"');
    expect(html).toContain('Em dia');
    expect(html).toContain('Atualizado em');
    expect(html).toContain('17/11/2026 às 20:10');
    expect(html).toContain('(horário de Brasília)');
    expect(html).toContain('dateTime="2026-11-17T20:10:05-03:00"');
  });

  it('compact (cards da Home): data curta e sem "(horário de Brasília)"', () => {
    const html = markup({
      status: statusFake({}),
      dataState: 'ok',
      compact: true,
      themeToken: 'lotomania',
    });
    expect(html).toContain('Em dia');
    expect(html).toContain('17/11 às 20:10');
    expect(html).not.toContain('horário de Brasília');
    expect(html).toContain('2026-11-17T20:10:05-03:00'); // dateTime completo
    expect(html).not.toContain('>2026-11-17T20:10:05-03:00<'); // nunca como TEXTO
  });

  it('min-h-7 reservada (sem reflow, docs/19 §1.3 item 1) e sem script', () => {
    const html = markup({ status: statusFake({}), dataState: 'ok' });
    expect(html).toContain('min-h-7');
    expect(html).not.toContain('<script');
  });

  it('failing: selo de warning e carimbo do último sucesso', () => {
    const html = markup({
      status: statusFake({ health: 'failing', errorClass: 'timeout' }),
      dataState: 'stale',
      reason: 'ingest-overdue',
      expectedContest: 3085,
    });
    // Prioridade: a fonte falhando VENCE o "Aguardando" (matriz linha 3).
    expect(html).toContain('Fonte indisponível — exibindo o último resultado válido');
    expect(html).not.toContain('Aguardando o resultado');
    expect(html).toContain('17/11/2026 às 20:10');
  });

  it('unavailable sem status e sem carimbo: só o selo "Sem dados ainda"', () => {
    const html = markup({ status: null, dataState: 'unavailable', carimboFallback: CARIMBO });
    expect(html).toContain('Sem dados ainda');
    expect(html).not.toContain('Atualizado em'); // sem dado, sem carimbo
  });

  it('sem status: carimbo vem do SNAPSHOT (carimboFallback), nunca do relógio', () => {
    const html = markup({ status: undefined, dataState: 'ok', carimboFallback: CARIMBO });
    expect(html).toContain('Em dia');
    expect(html).toContain('17/11/2026 às 20:10');
  });
});
