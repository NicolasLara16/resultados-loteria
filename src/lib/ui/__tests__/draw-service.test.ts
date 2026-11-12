import { describe, expect, it } from 'vitest';

import { createFixtureService } from '@/data/repository/fixture';

import { getDrawService } from '../draw-service';

/**
 * Provider da UI (src/lib/ui/draw-service.ts).
 *
 * Decisão B1 do manager: SEM troca de fonte em código de produção — o
 * provider só repassa o service do volume (DATA_DIR). `createFixtureService()`
 * (L4, fixtures REAIS com URL de origem, docs/09 §8) é usado AQUI, só em
 * teste unitário, para validar o comportamento esperado das páginas.
 */
describe('getDrawService (provider da UI)', () => {
  it('expõe as 5 operações do contrato DrawService', () => {
    const service = getDrawService();
    for (const metodo of [
      'getLatest',
      'getByNumber',
      'listRange',
      'recentContests',
      'allContests',
    ] as const) {
      expect(typeof service[metodo]).toBe('function');
    }
  });

  it('service de fixture (usado só em teste): getLatest devolve o concurso real 3084', async () => {
    const service = createFixtureService();
    const estado = await service.getLatest('megasena');
    // A fixture do 3084 pode ser ok ou stale conforme o relógio (regra do
    // docs/09 §2.3 sobre checkedAt/nextDrawDate): o dado é sempre o real.
    expect(estado.state === 'ok' || estado.state === 'stale').toBe(true);
    if (estado.state === 'ok' || estado.state === 'stale') {
      expect(estado.data.contest).toBe(3084);
      expect(estado.data.source.kind).toBe('caixa-oficial');
      expect(estado.data.source.url).toContain('servicebus2.caixa.gov.br');
      expect(estado.data.numbers).toHaveLength(6);
    }
  });

  it('service de fixture: concurso 3080 por número; inexistente = not-found', async () => {
    const service = createFixtureService();
    const ok = await service.getByNumber('megasena', 3080);
    expect(ok.state).toBe('ok');
    const ausente = await service.getByNumber('megasena', 3100);
    expect(ausente.state).toBe('not-found');
  });
});
