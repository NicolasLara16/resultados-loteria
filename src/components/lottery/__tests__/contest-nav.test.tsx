import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ContestNav } from '../ContestNav';

// ContestNavGoto é 'use client' e chama useRouter(), que exige o app router
// montado; nos testes de markup puro o substituímos por um stub. O campo
// "Ir para concurso" tem suíte própria em contest-nav-goto.test.tsx.
vi.mock('../ContestNavGoto', () => ({
  ContestNavGoto: () => null,
}));

// React SSR insere <!-- --> entre nós de texto adjacentes: removemos para asserts.
function limparComentarios(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * FIXTURES DE COMPONENTE (Fase A): números de concurso sintéticos APENAS
 * para testar os ponteiros de navegação. NÃO são concursos oficiais.
 */
const FIXTURE_BASE_URL = '/mega-sena/concurso';

function markup(overrides: Partial<Parameters<typeof ContestNav>[0]> = {}) {
  const props = {
    currentContest: 5000,
    firstContest: 1,
    lastContest: 5000,
    baseUrl: FIXTURE_BASE_URL,
    ...overrides,
  };
  return limparComentarios(renderToStaticMarkup(<ContestNav {...props} />));
}

describe('ContestNav (componente atômico puro)', () => {
  it('concurso intermediário tem Anterior e Próximo habilitados com hrefs corretos', () => {
    const html = markup({ currentContest: 3000, firstContest: 1, lastContest: 5000 });
    expect(html).toContain(`href="${FIXTURE_BASE_URL}/2999"`);
    expect(html).toContain(`href="${FIXTURE_BASE_URL}/3001"`);
    expect(html).not.toContain('aria-disabled="true"');
  });

  it('no primeiro concurso, Anterior fica desabilitado e não tem href', () => {
    const html = markup({ currentContest: 1, firstContest: 1, lastContest: 5000 });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain(`href="${FIXTURE_BASE_URL}/0"`);
    expect(html).toContain(`href="${FIXTURE_BASE_URL}/2"`);
  });

  it('no último concurso, Próximo fica desabilitado e não tem href', () => {
    const html = markup({ currentContest: 5000, firstContest: 1, lastContest: 5000 });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain(`href="${FIXTURE_BASE_URL}/5001"`);
  });

  it('atalho "Último" aponta para o hub da modalidade (sem /concurso)', () => {
    const html = markup();
    expect(html).toContain('href="/mega-sena"');
  });

  it('baseUrl sem sufixo /concurso mantém o próprio baseUrl como hub', () => {
    const html = markup({ baseUrl: '/mega-sena' });
    expect(html).toContain('href="/mega-sena"');
  });

  it('navegação acessível: landmark nav com aria-label e alvos de toque', () => {
    const html = markup();
    expect(html).toContain('aria-label="Navegação entre concursos"');
    expect(html).toContain('min-h-11'); // 44px (WCAG 2.5.8)
  });
});
