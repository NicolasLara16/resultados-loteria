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

describe('BetBoard (orquestrador do conferidor, docs/10 §2 Tela 5)', () => {
  it('exibe o concurso conferido e a data (marcados no servidor)', () => {
    const html = markup();
    expect(html).toContain('concurso 3000');
    expect(html).toContain('10/09/2025');
  });

  it('ações Limpar, Completar jogo e Validar aposta com alvos de 44px', () => {
    const html = markup();
    expect(html).toContain('Limpar');
    expect(html).toContain('Completar jogo');
    expect(html).toContain('Validar aposta');
    expect(html.split('min-h-11').length - 1).toBeGreaterThanOrEqual(3);
  });

  it('contador inicial pede as 6 dezenas do jogo simples', () => {
    expect(markup()).toContain('Selecione mais 6 dezenas para completar um jogo simples');
  });

  it('declara a privacidade: aposta nunca sai do navegador', () => {
    const html = markup();
    expect(html).toContain('100% no seu navegador');
    expect(html).toContain('não é enviada');
  });

  it('erro de validação tem região aria-live=polite', () => {
    expect(markup()).toContain('aria-live="polite"');
  });

  it('concurso parcial marca o badge de rateio em apuração (D9)', () => {
    expect(markup({ status: 'parcial' })).toContain('rateio em apuração');
  });
});
