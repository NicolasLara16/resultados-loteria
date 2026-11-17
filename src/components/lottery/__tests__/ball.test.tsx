import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Ball } from '../Ball';

/**
 * FIXTURES DE COMPONENTE (docs/10 §8.1, Fase A): números sintéticos criados
 * APENAS para testar a renderização. NÃO são resultados oficiais da CAIXA e
 * jamais devem ser usados fora dos testes de unidade.
 */
const FIXTURE_DEZENA = 6;
const FIXTURE_DEZENA_2_DIGITOS = 42;
const FIXTURE_ORDEM = 3;

function markup(props: Parameters<typeof Ball>[0]) {
  // React SSR insere <!-- --> entre nós de texto adjacentes: removemos para asserts.
  return renderToStaticMarkup(<Ball {...props} />).replace(/<!--[\s\S]*?-->/g, '');
}

describe('Ball (componente atômico puro)', () => {
  it('renderiza a dezena com padStart(2, "0") feito pela UI (D13)', () => {
    const html = markup({ number: FIXTURE_DEZENA });
    expect(html).toContain('>06<');
  });

  it('não reescreve dezenas que já têm 2 dígitos', () => {
    const html = markup({ number: FIXTURE_DEZENA_2_DIGITOS });
    expect(html).toContain('>42<');
  });

  it('leitor de tela lê o número natural ("Dezena 6"), não "zero seis"', () => {
    const html = markup({ number: FIXTURE_DEZENA });
    expect(html).toContain('aria-label="Dezena 6"');
    expect(html).not.toContain('aria-label="Dezena 06"');
  });

  it('parecer adm-design (BAIXA): o 00 da Lotomania é lido como "Dezena 00" (docs/11 §8.2)', () => {
    const html = markup({ number: 0 });
    expect(html).toContain('aria-label="Dezena 00"');
    // Nunca "Dezena 0" (sem o zero à esquerda, confusão com 100) nem
    // "Dezena 000" (dígito triplo).
    expect(html).not.toContain('aria-label="Dezena 0"');
    expect(html).not.toContain('aria-label="Dezena 000"');
    // Exibição visual continua com 2 dígitos (D13).
    expect(html).toContain('>00<');
  });

  it('acerto do 00 também fica "Dezena 00, acerto da aposta"', () => {
    const html = markup({ number: 0, hit: true });
    expect(html).toContain('aria-label="Dezena 00, acerto da aposta"');
  });

  it('tamanhos sm/md/lg mapeiam para as classes dos tokens', () => {
    expect(markup({ number: 1, size: 'sm' })).toContain('h-7 w-7');
    expect(markup({ number: 1, size: 'md' })).toContain('h-9 w-9');
    expect(markup({ number: 1, size: 'lg' })).toContain('h-12 w-12');
  });

  it('estado hit usa bg-success/text-on-success com anel e animação única', () => {
    const html = markup({ number: FIXTURE_DEZENA, hit: true });
    expect(html).toContain('bg-success');
    expect(html).toContain('text-on-success');
    expect(html).toContain('ring-2');
    expect(html).toContain('animate-pulse-once');
    expect(html).toContain('acerto da aposta');
  });

  it('estado normal usa o acento da modalidade (docs/15 §8.4 item 2)', () => {
    const html = markup({ number: FIXTURE_DEZENA });
    expect(html).toContain('bg-accent');
    expect(html).toContain('text-accent-ink');
    expect(html).toContain('volante-theme theme-mega-sena');
    expect(html).not.toContain('bg-action');
    expect(html).not.toContain('bg-lottery-mega-sena');
    expect(html).not.toContain('animate-pulse-once');
  });

  it('tema é dinâmico: a Quina não herda a cor da Mega', () => {
    const html = markup({ number: FIXTURE_DEZENA, themeToken: 'quina' });
    expect(html).toContain('volante-theme theme-quina');
    expect(html).not.toContain('theme-mega-sena');
  });

  it('exibe marcador visual da ordem de extração, oculto do leitor de tela', () => {
    const html = markup({ number: FIXTURE_DEZENA, orderIndex: FIXTURE_ORDEM });
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain(`>${FIXTURE_ORDEM}</span>`);
  });

  it('sem orderIndex não renderiza marcador', () => {
    expect(markup({ number: FIXTURE_DEZENA })).not.toContain('-right-1');
  });
});
