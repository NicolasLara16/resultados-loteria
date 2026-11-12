import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ContestNavGoto, parseConcursoValido } from '../ContestNavGoto';

// useRouter exige o app router montado; aqui só verificamos o markup
// estático e a validação pura (o push real é comportamento de integração,
// coberto na Fase B/D).
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

/** React SSR insere <!-- --> entre nós de texto adjacentes. */
function limparComentarios(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

const FIXTURE_FAIXA = { firstContest: 1, lastContest: 5000, baseUrl: '/mega-sena/concurso' };

function markup() {
  return limparComentarios(renderToStaticMarkup(<ContestNavGoto {...FIXTURE_FAIXA} />));
}

describe('ContestNavGoto — validação pura (docs/10 §3.5)', () => {
  it('aceita inteiro dentro da faixa', () => {
    expect(parseConcursoValido('3000', 1, 5000)).toBe(3000);
  });

  it('rejeita fora da faixa, não inteiro, vazio e não numérico', () => {
    expect(parseConcursoValido('5001', 1, 5000)).toBeNull();
    expect(parseConcursoValido('0', 1, 5000)).toBeNull();
    expect(parseConcursoValido('2.5', 1, 5000)).toBeNull();
    expect(parseConcursoValido('', 1, 5000)).toBeNull();
    expect(parseConcursoValido('abc', 1, 5000)).toBeNull();
    expect(parseConcursoValido(null, 1, 5000)).toBeNull();
  });

  it('aceita limites inclusivos (first e last)', () => {
    expect(parseConcursoValido('1', 1, 5000)).toBe(1);
    expect(parseConcursoValido('5000', 1, 5000)).toBe(5000);
  });
});

describe('ContestNavGoto — markup acessível', () => {
  it('label associado, input numérico com faixa e erro anunciado em aria-live', () => {
    const html = markup();
    expect(html).toContain('for="contestnav-goto"');
    expect(html).toContain('id="contestnav-goto"');
    expect(html).toContain('type="number"');
    expect(html).toContain('min="1"');
    expect(html).toContain('max="5000"');
    expect(html).toContain('aria-live="polite"');
  });

  it('botão de envio com alvo de toque >= 44px (WCAG 2.5.8)', () => {
    expect(markup()).toContain('min-h-11');
  });
});
