import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BetCounter } from '../BetCounter';

function markup(count: number, overrides: Partial<Parameters<typeof BetCounter>[0]> = {}) {
  const props = { currentCount: count, ...overrides };
  // React SSR insere <!-- --> entre nós de texto adjacentes: removemos para asserts.
  return renderToStaticMarkup(<BetCounter {...props} />).replace(/<!--[\s\S]*?-->/g, '');
}

describe('BetCounter (componente atômico puro, docs/10 §3.3)', () => {
  it('abaixo do mínimo: aviso neutro com quantas dezenas faltam', () => {
    const html = markup(4);
    expect(html).toContain('Selecione mais 2 dezenas para completar um jogo simples');
    expect(html).toContain('4 de 6 a 20 dezenas');
    expect(html).not.toContain('Aposta válida');
  });

  it('singulariza a mensagem quando falta 1 dezena', () => {
    const html = markup(5);
    expect(html).toContain('Selecione mais 1 dezena para');
  });

  it('faixa válida: jogos simples equivalentes C(n,6) (docs/10 §3.3: 7→7, 10→210)', () => {
    expect(markup(7)).toContain('7 dezenas = 7 jogos simples equivalentes.');
    expect(markup(10)).toContain('10 dezenas = 210 jogos simples equivalentes.');
  });

  it('aposta válida usa tom de sucesso (token success)', () => {
    expect(markup(6)).toContain('text-success');
  });

  it('limite atingido (20): aviso de limite + jogos equivalentes formatados', () => {
    const html = markup(20);
    expect(html).toContain('Limite máximo de 20 dezenas atingido');
    expect(html).toContain('20 dezenas = 38.760 jogos simples equivalentes.');
  });

  it('acima do limite: mensagem de erro defensiva', () => {
    const html = markup(21);
    expect(html).toContain('Quantidade acima do limite de 20 dezenas');
  });

  it('anuncia atualizações em região status (aria-live da matriz do docs/10 §4.1)', () => {
    expect(markup(4)).toContain('role="status"');
    expect(markup(20)).toContain('role="status"');
  });

  it('respeita min/max customizados (props estruturais)', () => {
    const html = markup(3, { minAllowed: 2, maxAllowed: 5, gameSize: 2 });
    expect(html).toContain('Aposta válida');
    expect(html).toContain('3 dezenas = 3 jogos simples equivalentes.');
  });
});
