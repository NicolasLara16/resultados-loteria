import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { VolanteCard } from '../VolanteCard';
import { VolanteGrid } from '../VolanteGrid';
import { eScaffold, getApresentacaoById, VOLANTE_MODALIDADES } from '../config';

/** React SSR insere <!-- --> entre nós de texto adjacentes. */
function limpar(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

function scaffold(id: string) {
  const cfg = getApresentacaoById(id) ?? VOLANTE_MODALIDADES.find((m) => m.id === id);
  if (!cfg || !eScaffold(cfg)) throw new Error(`${id} não tem andaime de regras`);
  return cfg;
}
const FIXTURE_MEGA = scaffold('megasena');

/** Andaime LITERAL de teste (a Lotomania saiu do config.ts no PR 3, D42). */
const FIXTURE_LOTOMANIA: import('../config').VolanteScaffoldConfig = {
  id: 'lotomania',
  slug: 'lotomania',
  name: 'Lotomania',
  resumo: '50 dezenas fixas de 00 a 99',
  universe: { min: 0, max: 99 },
  grid: { rows: 10, cols: 10 },
  pick: { min: 50, max: 50 },
  gameSize: 50,
  extra: null,
  price: {
    baseCents: 300,
    validFrom: '2026-11-12',
    sourceUrl: 'https://loterias.caixa.gov.br/wps/portal/loterias/landing/lotomania',
  },
  theme: { token: 'lotomania' },
};

function markupGrid(cfg = FIXTURE_MEGA, selected: number[] = []) {
  return limpar(
    renderToStaticMarkup(<VolanteGrid config={cfg} selected={selected} onToggle={() => {}} />),
  );
}

describe('VolanteCard (contêiner de papel, docs/11 §2.1)', () => {
  it('usa o tema de papel com picote tracejado e accent por token (B4)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <VolanteCard name="Mega-Sena" resumo="6 a 20 dezenas de 01 a 60" themeToken="mega-sena">
          <p>conteúdo</p>
        </VolanteCard>,
      ),
    );
    expect(html).toContain('volante-theme');
    expect(html).toContain('bg-paper');
    expect(html).toContain('border-dashed');
    expect(html).toContain('theme-mega-sena');
    expect(html).not.toMatch(/accent:.{0,4}#[0-9a-fA-F]{6}/);
  });
});

describe('VolanteGrid (grade genérica, docs/11 §3.1/§8.1 + parecer B6)', () => {
  it('Mega-Sena: 60 células role=checkbox em 10 colunas', () => {
    const html = markupGrid();
    expect(html.split('role="checkbox"').length - 1).toBe(60);
    expect(html).toContain('volante-grid-10');
  });

  it('Lotomania: 100 células, 00 no fim do bilhete (apresentação)', () => {
    const html = markupGrid(FIXTURE_LOTOMANIA);
    expect(html.split('role="checkbox"').length - 1).toBe(100);
    expect(html).toContain('volante-grid-10');
    expect(html).toContain('>00<');
    expect(html).toContain('>99<');
  });

  it('roving tabindex: apenas a primeira célula é tabulável (§8.1)', () => {
    const html = markupGrid();
    expect(html.split('tabindex="0"').length - 1).toBe(1);
    expect(html.split('tabindex="-1"').length - 1).toBe(59);
  });

  it('B6: aria-label SEM estado ("Dezena 6"); estado vai no aria-checked', () => {
    const html = markupGrid(FIXTURE_MEGA, [6]);
    expect(html).toContain('aria-label="Dezena 6"');
    expect(html).not.toContain('marcada"');
    expect(html).toContain('aria-checked="true"');
  });

  it('B6: SEM expansão ::after de 44px (2.5.8 AA ≥24px nas células de 28–32px)', () => {
    const html = markupGrid();
    expect(html).not.toContain('h-11 w-11');
  });

  it('marcada: indicador não cromático além da cor (anel + peso, B4/B6)', () => {
    const html = markupGrid(FIXTURE_MEGA, [6]);
    expect(html).toContain('bg-accent');
    expect(html).toContain('ring-2');
    expect(html).toContain('font-black');
  });

  it('aria-label do grupo usa o nome da modalidade (docs/11 §8.2)', () => {
    expect(markupGrid()).toContain('aria-label="Volante de apostas da Mega-Sena"');
  });

  it('disabled: opacidade e botões desabilitados (docs/10 §4.1.3)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <VolanteGrid config={FIXTURE_MEGA} selected={[]} disabled onToggle={() => {}} />,
      ),
    );
    expect(html).toContain('opacity-60');
    expect(html.split('disabled=""').length - 1).toBeGreaterThanOrEqual(60);
  });
});
