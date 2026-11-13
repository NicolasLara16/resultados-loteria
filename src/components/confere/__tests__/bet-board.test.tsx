import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BetBoard } from '../BetBoard';
import type { DrawResult } from '@/lotteries/core/types';

/**
 * FIXTURE DE COMPONENTE (Fase C): concurso sintético para o markup inicial do
 * BetBoard. NÃO é resultado oficial da CAIXA.
 */
const FIXTURE_DRAW: DrawResult = {
  lottery: 'megasena',
  contest: 3000,
  drawDate: '2025-09-10',
  special: false,
  numbers: [3, 17, 28, 41, 52, 59],
  extra: null,
  prizes: [],
  accumulated: false,
  status: 'completo',
  source: {
    kind: 'caixa-oficial',
    url: 'https://fixture.teste/caixa',
    fetchedAt: '2025-09-10T22:00:00-03:00',
    verifiedOfficial: true,
  },
};

function markup(over: Partial<DrawResult> = {}) {
  return renderToStaticMarkup(
    <BetBoard lotteryId="megasena" draw={{ ...FIXTURE_DRAW, ...over }} contest={3000} />,
  ).replace(/<!--[\s\S]*?-->/g, '');
}

describe('BetBoard (conferidor com visual do protótipo, docs/10 §2 Tela 5)', () => {
  it('palco em 2 colunas: slip de papel à esquerda, painel à direita', () => {
    const html = markup();
    expect(html).toContain('lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)]');
    expect(html).toContain('Seu jogo');
    expect(html).toContain('Dezenas marcadas');
    expect(html).toContain('Valor da aposta');
  });

  it('exibe o concurso conferido e a data (marcados no servidor)', () => {
    const html = markup();
    expect(html).toContain('concurso 3000');
    expect(html).toContain('10/09/2025');
  });

  it('ações Surpresinha/Limpar/Completar no slip (protótipo .actions)', () => {
    const html = markup();
    expect(html).toContain('Surpresinha');
    expect(html).toContain('Limpar');
    expect(html).toContain('Completar jogo');
    expect(html.split('min-h-11').length - 1).toBeGreaterThanOrEqual(4);
  });

  it('contador inicial: painel pede para montar o jogo (status do protótipo)', () => {
    expect(markup()).toContain('Toque nas dezenas do volante para montar o jogo.');
  });

  it('declara a privacidade: aposta nunca sai do navegador', () => {
    const html = markup();
    expect(html).toContain('100% no navegador');
    expect(html).toContain('não é enviada');
  });

  it('preço do painel vem da tabela versionada com aviso CAIXA (B2)', () => {
    const html = markup();
    expect(html).toContain('Valor da aposta');
    expect(html).toContain('—'); // sem aposta válida: nada de preço inferido
    expect(html).toContain('vale o preço cobrado pela CAIXA');
    expect(html).toContain('verificada em 2026-11-12');
  });

  it('erro de validação tem região aria-live (aria-live do painel)', () => {
    expect(markup()).toContain('aria-live="polite"');
    expect(markup()).toContain('aria-atomic="true"');
  });

  it('concurso parcial marca o badge de rateio em apuração (D9)', () => {
    expect(markup({ status: 'parcial' })).toContain('Rateio em apuração pela CAIXA');
  });
});
