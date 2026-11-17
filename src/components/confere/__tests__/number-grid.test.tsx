import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { NumberGrid } from '../NumberGrid';

/** React SSR insere <!-- --> entre nós de texto adjacentes. */
function limpar(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

const FIXTURE_UNIVERSO = { min: 1, max: 60 };

function markup(props: Partial<Parameters<typeof NumberGrid>[0]> = {}) {
  const base: Parameters<typeof NumberGrid>[0] = {
    universe: FIXTURE_UNIVERSO,
    selectedNumbers: [],
    onToggleNumber: () => {},
  };
  return limpar(renderToStaticMarkup(<NumberGrid {...base} {...props} />));
}

describe('NumberGrid (volante interativo, visual do protótipo + docs/10 §3.2/§5.1)', () => {
  it('grade com role=group e aria-label do universo', () => {
    const html = markup();
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Volante de dezenas de 1 a 60"');
  });

  it('60 células role=checkbox com aria-checked=false (bolas do protótipo)', () => {
    const html = markup();
    expect(html.split('role="checkbox"').length - 1).toBe(60);
    expect(html.split('aria-checked="false"').length - 1).toBe(60);
    // docs/15 §8.2: 10 colunas em 360px exigem célula circular >= 25px;
    // a altura de 36px fica só no desktop (sm:).
    expect(html).toContain('aspect-square');
    expect(html).toContain('min-h-6');
    // MV2-05 + correção adm-design M2 (paisagem): células maiores a partir de
    // 768px (md:), mantendo ~30px no mobile (36px no desktop/tablet).
    expect(html).toContain('md:min-h-9');
    // MV2-05 + correção adm-design M2 (paisagem): gap de 3px no mobile
    // (células ~30px@360) e 6px a partir de 768px (md:).
    expect(html).toContain('gap-[3px] md:gap-1.5');
  });

  it('tema da grade é dinâmico (nunca theme-mega-sena fixo)', () => {
    expect(markup()).toContain('theme-mega-sena');
    const quina = markup({ universe: { min: 1, max: 80 }, totalNumbers: 80, themeToken: 'quina' });
    expect(quina).toContain('theme-quina');
    expect(quina).not.toContain('theme-mega-sena');
    expect(quina.split('role="checkbox"').length - 1).toBe(80);
  });

  it('grade de 10 colunas também no mobile (docs/11 §7)', () => {
    const html = markup();
    expect(html).toContain('volante-grid-10');
    // docs/15 §8.3: só a grade de 5 colunas é limitada no desktop (mx-auto
    // max-w); a de 10 colunas ocupa a largura do cartão.
    expect(html).not.toContain('max-w-');
  });

  it('grade de 5 colunas é limitada no desktop (docs/15 §8.3, parecer adm-design)', () => {
    const html = markup({
      universe: { min: 1, max: 25 },
      totalNumbers: 25,
      cols: 5,
      themeToken: 'lotofacil',
    });
    expect(html).toContain('volante-grid-5');
    expect(html).toContain('mx-auto max-w-[26rem]');
  });

  it('dezena marcada: aria-checked=true e aria-label natural (não "05")', () => {
    const html = markup({ selectedNumbers: [5] });
    expect(html).toContain('aria-label="Dezena 5"');
    expect(html).not.toContain('Dezena 05');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('>05<'); // EXIBIÇÃO com 2 dígitos, label natural
  });

  it('roving tabindex: só o primeiro botão é tabulável (setas entram pós-hidratação)', () => {
    const html = markup();
    expect(html.split('tabindex="0"').length - 1).toBe(1);
    expect(html.split('tabindex="-1"').length - 1).toBe(59);
  });

  it('acertos do concurso ganham o estilo hit (bg-success + anel, docs/10 §3.6)', () => {
    const html = markup({ drawnNumbers: [7] });
    expect(html).toContain('bg-success');
    expect(html).toContain('ring-2');
  });

  it('B6: limite por aria-disabled (preserva roving tabindex)', () => {
    const html = markup({ limitReached: true });
    expect(html.split('aria-disabled="true"').length - 1).toBe(60);
    expect(html.split('disabled=""').length - 1).toBe(0);
  });

  it('disabled real: opacidade e botões desabilitados (docs/10 §4.1.3)', () => {
    const html = markup({ disabled: true });
    expect(html).toContain('opacity-60');
    expect(html.split('disabled=""').length - 1).toBeGreaterThanOrEqual(60);
  });

  it('Lotomania (universe 0..99): 100 células e o "00" no FIM do bilhete (docs/11 §3.1/§7)', () => {
    const html = markup({
      universe: { min: 0, max: 99 },
      totalNumbers: 100,
      themeToken: 'lotomania',
    });
    expect(html.split('role="checkbox"').length - 1).toBe(100);
    expect(html).toContain('theme-lotomania');
    // Ordem visual: a PRIMEIRA célula é a 01 e a ÚLTIMA é a 00 (D13: o domínio
    // continua 0..99 — a posição do 00 é apresentação).
    const primeira = html.indexOf('aria-label="Dezena 1"');
    const ultima = html.indexOf('aria-label="Dezena 00"');
    expect(primeira).toBeGreaterThan(-1);
    expect(ultima).toBeGreaterThan(-1);
    expect(ultima).toBeGreaterThan(primeira);
    expect(html.lastIndexOf('>00<')).toBeGreaterThan(html.lastIndexOf('>99<'));
  });

  it('Lotomania: rótulo do 00 é "Dezena 00" (docs/11 §8.2) e o estado fica no aria-checked', () => {
    const html = markup({
      universe: { min: 0, max: 99 },
      totalNumbers: 100,
      selectedNumbers: [0],
      themeToken: 'lotomania',
    });
    expect(html).toContain('aria-label="Dezena 00"');
    expect(html).not.toContain('aria-label="Dezena 0"');
    expect(html).toContain('aria-checked="true"');
  });
});
