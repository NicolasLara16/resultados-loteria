import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PrizeTable, type PrizeTier } from '../PrizeTable';

/** React SSR insere <!-- --> entre nós de texto adjacentes: removemos para asserts. */
function limparComentarios(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * FIXTURES DE COMPONENTE (docs/10 §8.1, Fase A): faixas/valores sintéticos
 * (inspirados na ESTRUTURA de centavos do docs/09 D27, mas NÃO são dados
 * oficiais da CAIXA). Uso exclusivo em testes de unidade.
 */
const FIXTURE_FAIXAS: PrizeTier[] = [
  { tier: 1, description: 'Sena (6 acertos)', winners: 0, prizeCents: 0 },
  { tier: 2, description: 'Quina (5 acertos)', winners: 7, prizeCents: 78_726_100 },
  { tier: 3, description: 'Quadra (4 acertos)', winners: 1_687, prizeCents: 1_000_00 },
];

function markup(props: Parameters<typeof PrizeTable>[0]) {
  return limparComentarios(renderToStaticMarkup(<PrizeTable {...props} />));
}

describe('PrizeTable (componente atômico puro)', () => {
  it('formata centavos como BRL dividindo por 100 (D27)', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: false, status: 'completo' });
    expect(html).toContain('R$\u00A0787.261,00');
    expect(html).toContain('R$\u00A01.000,00');
  });

  it('formata ganhadores com agrupamento pt-BR', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: false, status: 'completo' });
    expect(html).toContain('1.687');
  });

  it('faixa com winners === 0 mostra "Acumulou: sem rateio nesta faixa" (nunca estimativa — D20)', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: true, status: 'completo' });
    expect(html).toContain('Acumulou: sem rateio nesta faixa');
    expect(html).not.toContain('R$\u00A00,00');
  });

  it('accumulated exibe badge ACUMULOU apenas na faixa principal (Sena)', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: true, status: 'completo' });
    expect(html).toContain('ACUMULOU');
    // O badge aparece uma única vez (faixa tier 1).
    expect(html.split('ACUMULOU').length - 1).toBe(1);
  });

  it('sem accumulated não exibe o badge', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: false, status: 'completo' });
    expect(html).not.toContain('ACUMULOU');
  });

  it('status parcial omite TODOS os valores monetários e exibe badge de apuração', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: false, status: 'parcial' });
    expect(html).toContain('Rateio em apuração pela CAIXA');
    expect(html).not.toContain('R$');
    expect(html.match(/—/g)?.length).toBe(3); // uma célula "—" por faixa
  });

  it('tabela acessível: th scope, caption e cabeçalhos de coluna', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: false, status: 'completo' });
    expect(html).toContain('<caption class="sr-only"');
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
  });

  it('anuncia o estado parcial em região status (aria)', () => {
    const html = markup({ prizes: FIXTURE_FAIXAS, accumulated: false, status: 'parcial' });
    expect(html).toContain('role="status"');
  });
});
