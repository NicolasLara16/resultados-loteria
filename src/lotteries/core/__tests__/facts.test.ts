/**
 * Registro de fatos (V1, D64): `facts.ts` é espelho FIEL do docs/07 §15 e
 * coerente com `rules.ts` (preços, dezenas, universo).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { FACTS, getFact } from '../facts';
import { getById, listEnabled } from '../registry';

const DOC = readFileSync(join(process.cwd(), 'docs', '07-regras-modalidades.md'), 'utf8');
const SECTION = DOC.slice(DOC.indexOf('## 15.'));

/** Linhas `| XX-NN | fato | Fx | trecho | status |` do docs/07 §15. */
const DOC_ROWS = [
  ...SECTION.matchAll(/^\| ([A-Z]{2}-\d{2}) \|.*\| (F\d(?:, F\d)?) \|.*\| (.+) \|$/gm),
].map((m) => ({
  id: m[1]!,
  sources: m[2]!.split(', '),
  status: m[3]!.includes('BLOQUEADO') ? 'BLOQUEADO' : 'VERIFICADO',
}));

/** Tabela F1..F5 → URL (docs/07 §15.1). */
const DOC_SOURCES = new Map(
  [...SECTION.matchAll(/^\| (F\d) \| (https:\/\/\S+) \|/gm)].map((m) => [m[1]!, m[2]!]),
);

describe('facts.ts ↔ docs/07 §15', () => {
  it('mesmos factIds, mesmos status (38 verificados, 7 bloqueados)', () => {
    expect(DOC_ROWS.length).toBe(45);
    expect(FACTS.map((f) => f.id)).toEqual(DOC_ROWS.map((r) => r.id));
    for (const row of DOC_ROWS) {
      expect(getFact(row.id)?.status, row.id).toBe(row.status);
    }
    expect(FACTS.filter((f) => f.status === 'VERIFICADO')).toHaveLength(38);
    expect(FACTS.filter((f) => f.status === 'BLOQUEADO')).toHaveLength(7);
  });

  it('fonte principal de cada fato = URL da tabela de fontes do documento', () => {
    for (const row of DOC_ROWS) {
      expect(getFact(row.id)?.sourceUrl, row.id).toBe(DOC_SOURCES.get(row.sources[0]!));
    }
  });

  it('bloqueados não têm valores interpoláveis; verificados têm data e URL oficial', () => {
    for (const fact of FACTS) {
      expect(fact.sourceUrl.startsWith('https://loterias.caixa.gov.br/Paginas/')).toBe(true);
      expect(fact.verifiedAt).toBe('2026-11-23');
      if (fact.status === 'BLOQUEADO') expect(Object.keys(fact.values)).toEqual([]);
    }
  });

  it('só modalidades habilitadas (escopo da V1)', () => {
    const enabled = new Set(listEnabled().map((m) => m.id));
    for (const fact of FACTS) expect(enabled.has(fact.lottery), fact.id).toBe(true);
  });
});

describe('facts.ts ↔ rules.ts (fonte única de números, D42)', () => {
  const brl = (cents: number) => `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
  const cases = [
    { lottery: 'megasena', price: 'MS-02', pick: 'MS-01' },
    { lottery: 'lotofacil', price: 'LF-02', pick: 'LF-01' },
    { lottery: 'quina', price: 'QN-02', pick: 'QN-01' },
  ] as const;

  for (const c of cases) {
    it(`${c.lottery}: preço, dezenas e universo do fato = rules`, () => {
      const rules = getById(c.lottery)!.rules!;
      expect(getFact(c.price)?.values.preco).toBe(brl(rules.price.value));
      expect(getFact(c.pick)?.values.min).toBe(String(rules.pick.min));
      expect(getFact(c.pick)?.values.max).toBe(String(rules.pick.max));
      expect(getFact(c.pick)?.values.universo).toBe(String(rules.universe.max));
    });
  }

  it('lotomania: preço, 50 marcadas, 20 sorteadas e 00–99', () => {
    const rules = getById('lotomania')!.rules!;
    expect(getFact('LM-02')?.values.preco).toBe(brl(rules.price.value));
    expect(getFact('LM-01')?.values.marcados).toBe(String(rules.pick.min));
    expect(getFact('LM-01')?.values.sorteados).toBe(String(rules.drawSize));
    expect(rules.universe).toEqual({ min: 0, max: 99 });
  });
});
