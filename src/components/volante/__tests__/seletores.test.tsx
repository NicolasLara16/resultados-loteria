import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { GameSelector } from '../GameSelector';
import { SeuJogoPanel } from '../SeuJogoPanel';
import { ExtrasSelector } from '../ExtrasSelector';
import { eScaffold, getApresentacaoById, VOLANTE_MODALIDADES } from '../config';

/** React SSR insere <!-- --> entre nós de texto adjacentes. */
function limpar(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

const FIXTURES = new Map(VOLANTE_MODALIDADES.map((m) => [m.id, m]));
function scaffold(id: string) {
  const cfg = getApresentacaoById(id) ?? FIXTURES.get(id);
  if (!cfg || !eScaffold(cfg)) throw new Error(`${id} não tem andaime de regras`);
  return cfg;
}
const MEGA = scaffold('megasena');
const MAIS = scaffold('maismilionaria');
const DIA = scaffold('diadesorte');
const TIME = scaffold('timemania');

describe('GameSelector (links <a href>, parecer B1)', () => {
  it('modalidades habilitadas: links de documento completo (nunca next/link)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <GameSelector
          modalidades={[MEGA, MAIS]}
          activeSlug="mega-sena"
          enabledSlugs={['mega-sena', 'mais-milionaria']}
        />,
      ),
    );
    expect(html.split('<a ').length - 1).toBe(2);
    expect(html).toContain('href="/mega-sena/conferir"');
    expect(html).toContain('href="/mais-milionaria/conferir"');
    expect(html).toContain('aria-current="page"');
  });

  it('não habilitada: cartão "em breve" SEM link (D34)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <GameSelector modalidades={[MEGA, MAIS]} enabledSlugs={['mega-sena']} />,
      ),
    );
    expect(html.split('<a ').length - 1).toBe(1);
    expect(html).toContain('em breve');
    expect(html).toContain('aria-disabled="true"');
  });

  it('bloqueada (Timemania): SEM link e com o motivo F7/P15, nada inventado', () => {
    const html = limpar(renderToStaticMarkup(<GameSelector modalidades={[TIME]} />));
    expect(html.split('<a ').length - 1).toBe(0);
    expect(html).toContain('lista oficial');
    expect(html).toContain('aria-disabled="true"');
  });

  it('accent vem dos TOKENS via var(--color-lottery-<token>), sem hex (B4)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <GameSelector modalidades={[MEGA, MAIS]} enabledSlugs={['mega-sena', 'mais-milionaria']} />,
      ),
    );
    expect(html).toContain('theme-mais-milionaria');
    expect(html).not.toMatch(/#[0-9a-fA-F]{6}/);
  });
});

describe('SeuJogoPanel (docs/11 §6.1 item 5 / §10 + parecer B2)', () => {
  it('vazio: mensagem inicial; Limpar e Conferir desabilitados (Conferir exige N2)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <SeuJogoPanel config={MEGA} selected={[]} onClear={() => {}} onSurpresinha={() => {}} />,
      ),
    );
    expect(html).toContain('Toque nas dezenas do volante para montar o jogo.');
    // Limpar (nada selecionado) e Conferir (aguardando N2) desabilitados.
    expect(html.split('disabled=""').length - 1).toBe(2);
  });

  it('incompleto: aviso com quantas dezenas faltam', () => {
    const html = limpar(
      renderToStaticMarkup(
        <SeuJogoPanel
          config={MEGA}
          selected={[10, 20]}
          onClear={() => {}}
          onSurpresinha={() => {}}
        />,
      ),
    );
    expect(html).toContain('Marque mais 4 dezenas');
  });

  it('válido: stats 10 dezenas / R$ 1.260,00 e status pronto (D27, B2)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <SeuJogoPanel
          config={MEGA}
          selected={Array.from({ length: 10 }, (_, i) => i + 1)}
          onClear={() => {}}
          onSurpresinha={() => {}}
        />,
      ),
    );
    expect(html).toContain('R$\u00A01.260,00');
    expect(html).toContain('Jogo válido. Pronto para conferir.');
    // B2: rótulo é "Valor da aposta", nunca "valor oficial".
    expect(html).toContain('Valor da aposta');
    expect(html).not.toContain('Valor oficial');
  });

  it('preço mostra validFrom, fonte e o aviso de que vale o preço da CAIXA (B2)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <SeuJogoPanel
          config={MEGA}
          selected={Array.from({ length: 6 }, (_, i) => i + 1)}
          onClear={() => {}}
          onSurpresinha={() => {}}
        />,
      ),
    );
    expect(html).toContain('verificada em 2026-11-12');
    expect(html).toContain('vale o preço cobrado pela CAIXA');
    expect(html).toContain('https://loterias.caixa.gov.br/wps/portal/loterias/landing/megasena');
  });

  it('região aria-live anuncia contagem/estado (docs/11 §8.2)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <SeuJogoPanel config={MEGA} selected={[10]} onClear={() => {}} onSurpresinha={() => {}} />,
      ),
    );
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-atomic="true"');
  });
});

describe('ExtrasSelector (docs/11 §3.1 extras)', () => {
  it('trevos: 6 opções, todas marcadas respeitam o limite 2–6', () => {
    const html = limpar(
      renderToStaticMarkup(
        <ExtrasSelector
          extra={MAIS.extra!}
          selectedIds={[1, 2, 3, 4, 5, 6]}
          labels={(id) => `Trevo ${id}`}
          onToggle={() => {}}
        />,
      ),
    );
    expect(html.split('role="checkbox"').length - 1).toBe(6);
    expect(html.split('aria-checked="true"').length - 1).toBe(6);
    expect(html).toContain('aria-label="Trevos da Sorte Trevo 1, marcado"');
  });

  it('mês: 12 pílulas com rótulo dos meses', () => {
    const html = limpar(
      renderToStaticMarkup(
        <ExtrasSelector
          extra={DIA.extra!}
          selectedIds={[3]}
          labels={(id) => `Mês ${id}`}
          onToggle={() => {}}
        />,
      ),
    );
    expect(html.split('role="checkbox"').length - 1).toBe(12);
    expect(html).toContain('Mar (03)');
    expect(html).toContain('aria-label="Mês de Sorte Mês 3, marcado"');
  });

  it('time: SEM lista oficial NADA é renderizado (F7/P15, nada inventado)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <ExtrasSelector
          extra={TIME.extra!}
          selectedIds={[]}
          labels={() => 'NÃO DEVERIA EXISTIR'}
          onToggle={() => {}}
        />,
      ),
    );
    expect(html).not.toContain('NÃO DEVERIA EXISTIR');
    expect(html).toContain('disponível quando a lista oficial');
  });
});
