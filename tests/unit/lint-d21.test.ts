import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Prova que as regras de lint da D21 disparam (docs/00 D21, docs/08 A1).
 * Usa lintText com caminhos virtuais; nenhum arquivo é criado.
 */
const eslint = new ESLint({ cwd: process.cwd() });

// A primeira execução carrega toda a config (Next, typescript-eslint, boundaries): lenta.
beforeAll(async () => {
  await eslint.lintText('export const warmup = 1;\n', { filePath: 'src/warmup.ts' });
}, 120_000);

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => `${m.ruleId}: ${m.message}`);
}

const FERRAMENTAS = 'src/app/(ferramentas)/[loteria]/conferir/fixture.tsx';
const INFORMATIVO = 'src/app/(informativo)/fixture.tsx';

describe('D21: navegação para o conferidor', { timeout: 60_000 }, () => {
  it('bloqueia next/link para /conferir', async () => {
    const code = `import Link from 'next/link';
export default function P() { return <Link href="/mega-sena/conferir">x</Link>; }`;
    expect((await ruleIds(code, INFORMATIVO)).join('\n')).toMatch(/no-restricted-syntax.*D21/);
  });

  it('bloqueia next/link com template literal para /conferir', async () => {
    const code =
      'import Link from "next/link";\nconst s = "mega-sena";\nexport default function P() { return <Link href={`/${s}/conferir`}>x</Link>; }';
    expect((await ruleIds(code, INFORMATIVO)).join('\n')).toMatch(/no-restricted-syntax.*D21/);
  });

  it('bloqueia router.push / replace / prefetch para /conferir', async () => {
    for (const method of ['push', 'replace', 'prefetch']) {
      const code = `'use client';
import { useRouter } from 'next/navigation';
export function useX() { const router = useRouter(); return () => router.${method}('/conferir?concurso=1'); }`;
      expect((await ruleIds(code, 'src/components/lottery/fixture.tsx')).join('\n')).toMatch(
        /no-restricted-syntax.*D21/,
      );
    }
  });

  it('bloqueia redirect() para /conferir', async () => {
    const code = `import { redirect } from 'next/navigation';
export default function P() { redirect('/conferir'); }`;
    expect((await ruleIds(code, INFORMATIVO)).join('\n')).toMatch(/no-restricted-syntax.*D21/);
  });

  it('permite <a href="/conferir"> e next/link para outras rotas', async () => {
    const code = `import Link from 'next/link';
export default function P() { return <div>
  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21 */}
  <a href="/conferir">c</a><Link href="/mega-sena">m</Link></div>; }`;
    expect(await ruleIds(code, INFORMATIVO)).toEqual([]);
  });
});

describe('D21: (ferramentas) sem anúncios, scripts nem next/link', { timeout: 60_000 }, () => {
  it.each([
    `import { AdSlot } from '@/components/ads/AdSlot';`,
    `import { AdSlot } from '../../../../components/ads/AdSlot';`,
    `import Script from 'next/script';`,
    `import Link from 'next/link';`,
  ])('bloqueia: %s', async (imp) => {
    const msgs = await ruleIds(`${imp}\nexport const x = 1;`, FERRAMENTAS);
    expect(msgs.join('\n')).toMatch(/no-restricted-imports.*D21/);
  });

  it('o mesmo import de anúncios é permitido em (informativo)', async () => {
    const msgs = await ruleIds(
      `import { AdSlot } from '@/components/ads/AdSlot';\nexport const x = AdSlot;`,
      INFORMATIVO,
    );
    expect(msgs.join('\n')).not.toMatch(/no-restricted-imports/);
  });
});

describe('D21: pastas do conferidor (confere/, volante/, conferidor/)', { timeout: 60_000 }, () => {
  const PASTAS = [
    'src/components/confere/BetBoard.tsx',
    'src/components/volante/VolanteGrid.tsx',
    'src/components/conferidor/Volante.tsx',
  ];

  it.each(PASTAS)('bloqueia next/link e anúncios em %s', async (file) => {
    const msgs = await ruleIds(
      `import Link from 'next/link';\nimport { AdSlot } from '@/components/ads/AdSlot';\nexport const x = [Link, AdSlot];`,
      file,
    );
    expect(msgs.join('\n')).toMatch(/no-restricted-imports.*D21/);
  });

  it.each(PASTAS)('bloqueia src/data (boundaries) em %s', async (file) => {
    const msgs = await ruleIds(
      `import { getDrawService } from '@/data/service';\nexport const x = getDrawService;`,
      file,
    );
    expect(msgs.join('\n')).toMatch(/boundaries\/dependencies.*src\/data/);
  });
});
