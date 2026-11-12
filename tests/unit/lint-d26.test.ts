import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Prova que as regras de lint do L0 da Fase 02 disparam (docs/09 §2.1/§4.1, D26):
 * código da CLI sem "@/" nem "server-only", e Client Components sem src/data.
 * Usa lintText com caminhos virtuais; nenhum arquivo é criado.
 */
const eslint = new ESLint({ cwd: process.cwd() });

beforeAll(async () => {
  await eslint.lintText('export const warmup = 1;\n', { filePath: 'src/warmup.ts' });
}, 120_000);

async function messages(code: string, filePath: string): Promise<string> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => `${m.ruleId}: ${m.message}`).join('\n');
}

describe('D26: código alcançável pela CLI', { timeout: 60_000 }, () => {
  it.each([
    'scripts/ingest.ts',
    'src/data/repository/read.ts',
    'src/data/ingest/latest.ts',
    'src/lotteries/megasena/schema.ts',
  ])('bloqueia o alias "@/" em %s', async (file) => {
    const out = await messages(
      `import { getById } from '@/lotteries/core/registry';\nexport const x = getById;`,
      file,
    );
    expect(out).toMatch(/no-restricted-imports.*D26/);
  });

  it.each(['scripts/ingest.ts', 'src/data/repository/read.ts', 'src/lotteries/core/x.ts'])(
    'bloqueia "server-only" em %s',
    async (file) => {
      expect(await messages(`import 'server-only';\nexport const x = 1;`, file)).toMatch(
        /no-restricted-imports.*server-only/,
      );
    },
  );

  it('mantém a proibição de Next/React no domínio', async () => {
    expect(
      await messages(
        `import { notFound } from 'next/navigation';\nexport const x = notFound;`,
        'src/lotteries/megasena/rules.ts',
      ),
    ).toMatch(/no-restricted-imports.*Next\/React/);
  });

  it('permite imports relativos na CLI', async () => {
    expect(
      await messages(
        `import { getById } from '../src/lotteries/core/registry';\nexport const x = getById;`,
        'scripts/ingest.ts',
      ),
    ).not.toMatch(/no-restricted-imports/);
  });

  it('permite "server-only" e "@/" em src/data/service.ts', async () => {
    expect(
      await messages(
        `import 'server-only';\nimport { getById } from '@/lotteries/core/registry';\nexport const x = getById;`,
        'src/data/service.ts',
      ),
    ).not.toMatch(/no-restricted-imports/);
  });
});

describe('docs/09 §2.1: Client Components não importam src/data', { timeout: 60_000 }, () => {
  it.each([
    `import { svc } from '@/data/service';`,
    `import { read } from '@/data/repository/read';`,
    `import { read } from '../../data/repository/read';`,
  ])('bloqueia em arquivo "use client": %s', async (imp) => {
    const out = await messages(
      `'use client';\n${imp}\nexport const x = 1;`,
      'src/components/conferidor/Volante.tsx',
    );
    expect(out).toMatch(/no-restricted-syntax.*src\/data/);
  });

  it('permite no Server Component (page.tsx) de (ferramentas)', async () => {
    const out = await messages(
      `import { svc } from '@/data/service';\nexport const x = svc;`,
      'src/app/(ferramentas)/[loteria]/conferir/page.tsx',
    );
    expect(out).not.toMatch(/no-restricted-syntax/);
  });

  it('não confunde nomes parecidos ("@/database", "./metadata")', async () => {
    const out = await messages(
      `'use client';\nimport { a } from '@/database';\nimport { b } from './metadata';\nexport const x = [a, b];`,
      'src/components/x/Y.tsx',
    );
    expect(out).not.toMatch(/no-restricted-syntax.*src\/data/);
  });
});

describe('docs/00 §3.3: Client Components importam só as regras puras', { timeout: 60_000 }, () => {
  const CLIENT = 'src/components/confere/BetBoard.tsx';

  it.each([
    `import { getById } from '@/lotteries/core/registry';`,
    `import { megaSenaModule } from '@/lotteries/megasena';`,
    `import { megaSenaModule } from '@/lotteries/megasena/index';`,
    `import { DrawSchema } from '@/lotteries/megasena/schema';`,
    `import { adaptCaixaMegaSena } from '@/lotteries/megasena/adapter';`,
    `import { getById } from '../../lotteries/core/registry';`,
    `import { makeDrawSchema } from '@/lotteries/core/caixa-schema';`,
    `import { brDateToIso } from '@/lotteries/core/adapt-common';`,
    `import { quinaModule } from '@/lotteries/quina';`,
    `import { DrawSchema } from '@/lotteries/maismilionaria/schema';`,
  ])('bloqueia em arquivo "use client": %s', async (imp) => {
    const out = await messages(`'use client';\n${imp}\nexport const x = 1;`, CLIENT);
    expect(out).toMatch(/no-restricted-syntax.*§3\.3/);
  });

  it.each([
    `import { megaSenaRules } from '@/lotteries/megasena/rules';`,
    `import type { Bet } from '@/lotteries/core/types';`,
    `import type { LotteryModule } from '@/lotteries/core/registry';`,
    `import { winCounts } from '@/lotteries/core/combinatorics';`,
    `import { checkNumericBet } from '@/lotteries/core/check';`,
    `import { TIMEMANIA_TEAMS } from '@/lotteries/timemania/teams';`,
    `import { MONTHS } from '@/lotteries/diadesorte/months';`,
    `import { quinaRules } from '@/lotteries/quina/rules';`,
  ])('permite em arquivo "use client": %s', async (imp) => {
    const out = await messages(`'use client';\n${imp}\nexport const x = 1;`, CLIENT);
    expect(out).not.toMatch(/§3\.3/);
  });

  it('Server Component (sem "use client") pode usar o registry', async () => {
    const out = await messages(
      `import { getLottery } from '@/lotteries/core/registry';\nexport const x = getLottery;`,
      'src/app/(informativo)/[loteria]/page.tsx',
    );
    expect(out).not.toMatch(/§3\.3/);
  });
});
