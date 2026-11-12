import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { NumberGrid } from '../NumberGrid';

/** React SSR insere <!-- --> entre nós de texto adjacentes. */
function limparComentarios(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

const FIXTURE_UNIVERSO = { min: 1, max: 60 };

function markup(props: Partial<Parameters<typeof NumberGrid>[0]> = {}) {
  const base: Parameters<typeof NumberGrid>[0] = {
    universe: FIXTURE_UNIVERSO,
    selectedNumbers: [],
    onToggleNumber: () => {},
  };
  return limparComentarios(renderToStaticMarkup(<NumberGrid {...base} {...props} />));
}

describe('NumberGrid (volante interativo, docs/10 §3.2/§5.1)', () => {
  it('grade com role=group e aria-label do universo', () => {
    const html = markup();
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Volante de dezenas da modalidade de 1 a 60"');
  });

  it('60 botões com role=checkbox, aria-checked=false e alvo 44px', () => {
    const html = markup();
    expect(html.split('role="checkbox"').length - 1).toBe(60);
    expect(html.split('aria-checked="false"').length - 1).toBe(60);
    expect(html).toContain('h-11 w-11');
  });

  it('dezena marcada: aria-checked=true e aria-label natural (não "05")', () => {
    const html = markup({ selectedNumbers: [5] });
    expect(html).toContain('aria-label="Dezena 5, marcada"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('>05<'); // EXIBIÇÃO com 2 dígitos, label natural
  });

  it('roving tabindex: só o primeiro botão é tabulável (setas entram pós-hidratação)', () => {
    const html = markup();
    expect(html.split('tabindex="0"').length - 1).toBe(1);
    expect(html.split('tabindex="-1"').length - 1).toBe(59);
  });

  it('acertos do concurso ganham o estilo hit (bg-success + anel)', () => {
    const html = markup({ drawnNumbers: [7] });
    expect(html).toContain('bg-success');
    expect(html).toContain('ring-2');
  });

  it('disabled desabilita todos os botões e reduz a opacidade (docs/10 §4.1.3)', () => {
    const html = markup({ disabled: true });
    expect(html.split('disabled=""').length - 1).toBeGreaterThanOrEqual(60);
    expect(html).toContain('opacity-60');
  });
});
