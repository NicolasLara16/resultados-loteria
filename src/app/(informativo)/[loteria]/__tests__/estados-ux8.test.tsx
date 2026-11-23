import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import LoteriaError from '../error';
import LoteriaLoading from '../loading';
import ConferirError from '../../../(ferramentas)/[loteria]/conferir/error';

/**
 * UX-8(a)/(b) (docs/19 §1.2 item 8; MV2-12): unidade dos estados de LOADING
 * e ERROR do segmento `[loteria]` — skeleton PROPORCIONAL ao card real
 * (sem salto de layout, `aria-busy`) e `error.tsx` SEM `<main>` duplicado
 * (o root layout já fornece `<main id="conteudo">`) com CTA `<a href>` D21.
 */

function limpar(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

describe('UX-8(a): loading.tsx com skeleton proporcional (MV2-12)', () => {
  const html = limpar(renderToStaticMarkup(<LoteriaLoading />));

  it('aria-busy sinaliza carregamento para leitores de tela', () => {
    expect(html).toContain('aria-busy="true"');
  });

  it('skeleton tem blocos proporcionais ao card real (título/status/dezenas/rateio)', () => {
    expect(html).toContain('h-8 w-64'); // título
    expect(html).toContain('h-7 w-52'); // selo/status
    // 12 bolinhas de dezena (tamanho real h-9 w-9).
    expect(html.split('h-9 w-9').length - 1).toBe(12);
    // 7 linhas de rateio (máximo real de faixas — Lotomania, D46).
    expect(html.split('h-5 w-full').length - 1).toBe(7);
  });

  it('não é mais o retângulo genérico h-64 (UX-8a: causa de salto de layout)', () => {
    expect(html).not.toContain('h-64');
  });
});

describe('UX-8(b): error.tsx SEM <main> duplicado, com CTA <a href> (D21)', () => {
  const erro = new Error('falha de teste');

  it('(informativo)/[loteria]/error.tsx: <div>, sem <main>, CTA Recarregar', () => {
    const html = limpar(
      renderToStaticMarkup(<LoteriaError error={erro} reset={() => undefined} />),
    );
    expect(html).not.toContain('<main');
    expect(html).toContain('Não foi possível carregar os resultados');
    expect(html).toContain('Recarregar');
    // P2: nenhum número inventado na falha.
    expect(html).not.toContain('concurso');
  });

  it('(ferramentas)/[loteria]/conferir/error.tsx: <div>, sem <main>, CTA <a href> D21', () => {
    const html = limpar(
      renderToStaticMarkup(<ConferirError error={erro} reset={() => undefined} />),
    );
    expect(html).not.toContain('<main');
    expect(html).toContain('Não foi possível abrir o conferidor');
    // D21: navegação de documento completo (nunca next/link).
    expect(html).toContain('<a href="/"');
    expect(html).not.toContain('next/link');
  });
});
