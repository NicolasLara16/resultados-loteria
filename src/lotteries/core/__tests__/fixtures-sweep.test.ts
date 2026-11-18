/**
 * VARREDURA DE EVIDÊNCIA (falso positivo do rateio, 2026-11-18): TODAS as
 * fixtures REAIS das modalidades HABILITADAS passam por `adapt` +
 * `assertConsistency` — ou seja, nenhum payload oficial conhecido dessas
 * modalidades tem faixa intermediária zerada que dispare a heurística. Se
 * uma captura futura trouxer o padrão do 2990 (prefixo contíguo de faixas
 * zeradas — Lotomania, D71), a correção equivalente é aplicada COM fixture
 * (mesma evidência).
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { listEnabled } from '../../core/registry';
import type { DrawResult } from '../../core/types';

const REPO = process.cwd();

describe('evidência: fixtures reais das habilitadas passam em adapt + assertConsistency', () => {
  for (const mod of listEnabled()) {
    it(`${mod.id}: todas as fixtures .caixa.json adaptam e são consistentes`, () => {
      const dir = join(REPO, 'tests', 'fixtures', mod.id);
      const files = readdirSync(dir).filter((f) => f.endsWith('.caixa.json'));
      expect(files.length, `${mod.id} sem fixtures`).toBeGreaterThan(0);
      for (const file of files) {
        const raw = JSON.parse(readFileSync(join(dir, file), 'utf8')) as unknown;
        const meta = JSON.parse(
          readFileSync(join(dir, file.replace('.caixa.json', '.caixa.meta.json')), 'utf8'),
        ) as { url: string; fetchedAt: string };
        const draw = mod.adapt!(raw, {
          kind: 'caixa-oficial',
          url: meta.url,
          fetchedAt: meta.fetchedAt,
          verifiedOfficial: true,
        });
        mod.assertConsistency!(draw as DrawResult, meta.fetchedAt);
      }
    });
  }
});
