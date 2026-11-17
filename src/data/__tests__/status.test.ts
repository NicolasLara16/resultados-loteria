/**
 * Testes do status da ingestão (docs/17 §2.4, D55; A4):
 *
 * 1. Schema Zod por modalidade (parametrizado por `listWithData()`):
 *    `defaultStatus` é válido e o schema REJEITA fase/saúde/classe de erro
 *    desconhecidas, `lottery` divergente, versão errada e carimbo fora de ISO.
 * 2. Escrita ATÔMICA sob o lock D23 (o chamador segura o lock; aqui valida-se
 *    tmp + rename, sem resíduo) e leitura TOLERANTE: ausente, malformado ou
 *    inválido → `undefined`, NUNCA exceção — status ruim não derruba a UI.
 * 3. `DrawService.getStatus()`: valida por Zod e devolve `undefined` quando
 *    ausente/inválido ou quando o repositório não tem `dataDir` (fixture).
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, afterEach, describe, expect, it } from 'vitest';

import { listWithData } from '../../lotteries/core/registry';
import type { DrawRepository } from '../types';
import {
  IngestStatusSchema,
  STATUS_MAX_BYTES,
  defaultStatus,
  readStatus,
  writeStatus,
  type IngestStatus,
} from '../ingest/status';
import { createDrawRepository } from '../repository/read';
import { createDrawService } from '../service';

let dir = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ingest-status-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Status válido de exemplo, variando por modalidade. */
function sampleStatus(lottery: string): IngestStatus {
  const base = defaultStatus(lottery as never, new Date('2026-11-17T20:10:05-03:00'));
  return {
    ...base,
    lastAttemptAt: '2026-11-17T20:10:05-03:00',
    lastSuccessAt: '2026-11-17T20:10:06-03:00',
    lastContest: 3085,
    phase: 'window',
    health: 'retrying',
    errorClass: 'network',
    consecutiveFailures: 2,
    windowAttempts: 1,
    nextAttemptAt: '2026-11-17T20:20:00-03:00',
    circuit: {
      'servicebus2.caixa.gov.br': {
        failures: 2,
        state: 'closed',
        openUntil: null,
      },
    },
  };
}

describe('IngestStatusSchema — defaultStatus válido para as 7 modalidades', () => {
  it('defaultStatus passa no schema e tem circuito fechado', () => {
    for (const mod of listWithData()) {
      const status = defaultStatus(mod.id, new Date('2026-11-17T20:00:00-03:00'));
      const parsed = IngestStatusSchema.safeParse(status);
      expect(parsed.success, mod.id).toBe(true);
      expect(status.health).toBe('ok');
      expect(status.consecutiveFailures).toBe(0);
      expect(status.circuit).toEqual({});
    }
  });
});

describe('writeStatus/readStatus — escrita atômica e leitura tolerante (docs/17 §2.4)', () => {
  it('roundtrip: writeStatus → readStatus devolve o MESMO status, sem resíduo de tmp', () => {
    for (const mod of listWithData()) {
      const status = sampleStatus(mod.id);
      writeStatus(dir, mod.id, status);
      expect(readStatus(dir, mod.id)).toEqual(status);
      // atômico: nenhum .tmp-<pid> sobrou no diretório
      const files = readdirSync(join(dir, mod.id));
      expect(files.filter((f) => f.includes('.tmp-'))).toEqual([]);
      expect(files).toContain('status.json');
    }
  });

  it('sobrescreve o status anterior (última tentativa vence)', () => {
    const first = sampleStatus('megasena');
    writeStatus(dir, 'megasena', first);
    const second: IngestStatus = {
      ...first,
      health: 'ok',
      errorClass: null,
      consecutiveFailures: 0,
      windowAttempts: 0,
      updatedAt: '2026-11-17T20:20:00-03:00',
    };
    writeStatus(dir, 'megasena', second);
    expect(readStatus(dir, 'megasena')).toEqual(second);
  });

  it('TOLERANTE: arquivo ausente → undefined (nunca lança)', () => {
    for (const mod of listWithData()) {
      expect(readStatus(dir, mod.id)).toBeUndefined();
    }
  });

  it('TOLERANTE: JSON malformado → undefined (nunca derruba a UI)', () => {
    mkdirSync(join(dir, 'megasena'), { recursive: true });
    writeFileSync(join(dir, 'megasena', 'status.json'), '{ truncado', 'utf8');
    expect(readStatus(dir, 'megasena')).toBeUndefined();
  });

  it('TOLERANTE: status.json que é diretório ou maior que o teto → undefined (revisão adm-eng)', () => {
    mkdirSync(join(dir, 'megasena', 'status.json'), { recursive: true });
    expect(readStatus(dir, 'megasena')).toBeUndefined();
    mkdirSync(join(dir, 'quina'), { recursive: true });
    writeFileSync(join(dir, 'quina', 'status.json'), ' '.repeat(STATUS_MAX_BYTES + 1), 'utf8');
    expect(readStatus(dir, 'quina')).toBeUndefined();
  });

  it('writeStatus que falha no rename não deixa tmp para trás (revisão adm-eng)', () => {
    // status.json como DIRETÓRIO não vazio faz o rename falhar:
    mkdirSync(join(dir, 'megasena', 'status.json', 'x'), { recursive: true });
    expect(() => writeStatus(dir, 'megasena', sampleStatus('megasena'))).toThrow();
    expect(readdirSync(join(dir, 'megasena')).filter((f) => f.includes('.tmp-'))).toEqual([]);
  });

  it('TOLERANTE: campo inválido (health desconhecido) → undefined', () => {
    const status = sampleStatus('megasena');
    writeStatus(dir, 'megasena', status);
    const onDisk = JSON.parse(readFileSync(join(dir, 'megasena', 'status.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    onDisk.health = 'parece-ok';
    writeFileSync(join(dir, 'megasena', 'status.json'), JSON.stringify(onDisk), 'utf8');
    expect(readStatus(dir, 'megasena')).toBeUndefined();
  });

  it('TOLERANTE: lottery divergente ou schemaVersion errada → undefined', () => {
    const status = sampleStatus('megasena');
    writeStatus(dir, 'megasena', status);
    const onDisk = JSON.parse(readFileSync(join(dir, 'megasena', 'status.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    onDisk.lottery = 'quina';
    writeFileSync(join(dir, 'megasena', 'status.json'), JSON.stringify(onDisk), 'utf8');
    expect(readStatus(dir, 'megasena')).toBeUndefined();

    onDisk.lottery = 'megasena';
    onDisk.schemaVersion = 99;
    writeFileSync(join(dir, 'megasena', 'status.json'), JSON.stringify(onDisk), 'utf8');
    expect(readStatus(dir, 'megasena')).toBeUndefined();
  });

  it('writeStatus RECUSA status inválido (falha fechada) e não estraga o anterior', () => {
    const status = sampleStatus('megasena');
    writeStatus(dir, 'megasena', status);
    const invalid = { ...status, health: 'explodido' } as unknown as IngestStatus;
    expect(() => writeStatus(dir, 'megasena', invalid)).toThrow(/schema/);
    expect(readStatus(dir, 'megasena')).toEqual(status); // anterior intacto
  });

  it('writeStatus recusa lottery divergente do status', () => {
    const status = sampleStatus('megasena');
    expect(() => writeStatus(dir, 'quina', status)).toThrow(/schema/);
  });
});

describe('DrawService.getStatus (docs/17 §2.4) — valida por Zod, nunca inventa', () => {
  it('status válido → objeto igual ao gravado', async () => {
    const status = sampleStatus('megasena');
    writeStatus(dir, 'megasena', status);
    const service = createDrawService(createDrawRepository(dir));
    expect(await service.getStatus('megasena')).toEqual(status);
  });

  it('status ausente/corrompido → undefined (nunca lança)', async () => {
    const service = createDrawService(createDrawRepository(dir));
    expect(await service.getStatus('megasena')).toBeUndefined();
    mkdirSync(join(dir, 'quina'), { recursive: true });
    writeFileSync(join(dir, 'quina', 'status.json'), 'não-json', 'utf8');
    expect(await service.getStatus('quina')).toBeUndefined();
  });

  it('repositório sem dataDir (fixture) → undefined', async () => {
    const repoSemDataDir = {
      read: async () => ({ ok: false as const, reason: 'snapshot-missing' as const }),
    } as unknown as DrawRepository;
    const service = createDrawService(repoSemDataDir);
    expect(await service.getStatus('megasena')).toBeUndefined();
  });
});
