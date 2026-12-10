import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import GlobalError from '../global-error';
import RaizError from '../error';
import ContatoPage from '../(informativo)/contato/page';
import PoliticaPage from '../(informativo)/politica-de-privacidade/page';
import SobrePage from '../(informativo)/sobre/page';
import TermosPage from '../(informativo)/termos-de-uso/page';

/**
 * Fase 05 onda 2 (docs/32): páginas legais/institucionais com conteúdo
 * factual e marcadores [PREENCHER PELO DONO]. As asserções de marcador
 * EXISTEM para impedir lançamento sem preencher: ao preencher, o dono remove
 * o marcador da página E a linha correspondente daqui.
 */

const limpar = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');
const markup = (node: React.JSX.Element) => limpar(renderToStaticMarkup(node));

describe('páginas legais — conteúdo factual mínimo (docs/04 §2)', () => {
  it('privacidade: apostas no navegador, sem cookies de rastreamento, sem telemetria, sem anúncios ativos', () => {
    const html = markup(<PoliticaPage />);
    expect(html).toContain('inteiramente no seu navegador');
    expect(html).toContain('não são enviadas');
    expect(html).toContain('não define cookies próprios');
    expect(html).toContain('não veicula anúncios');
    expect(html).not.toMatch(/não coletamos dado algum|não coletamos nenhum dado/i);
  });

  it('privacidade: logs técnicos do servidor descritos com precisão (docs/04 §2.6)', () => {
    const html = markup(<PoliticaPage />);
    expect(html).toContain('logs técnicos');
    expect(html).toContain('endereço IP');
  });

  it('termos: sem apostas, sem vínculo com a CAIXA, canal oficial, +18 e jogo responsável', () => {
    const html = markup(<TermosPage />);
    expect(html).toMatch(/não realiza apostas/i);
    expect(html).toContain('sem relação oficial com a Caixa');
    expect(html).toContain('vedadas a menores de 18 anos');
    expect(html).toContain('responsabilidade');
    expect(html).toContain('casa lotérica credenciada');
  });

  it('sobre: fontes oficiais identificadas e metodologia (ingestão + validação)', () => {
    const html = markup(<SobrePage />);
    expect(html).toContain('Fonte oficial');
    expect(html).toContain('validação de esquema');
    expect(html).toContain('número inventado');
    expect(html).toContain('Mega-Sena');
  });

  it('contato: sem formulário e sem promessa de prazo', () => {
    const html = markup(<ContatoPage />);
    expect(html).toContain('não tem cadastro');
    expect(html).toContain('não há formulário');
    expect(html).not.toMatch(/24 horas|prazo de resposta|responderemos em/i);
  });

  it('marcadores [PREENCHER PELO DONO] presentes nas 4 páginas (bloqueiam o lançamento)', () => {
    for (const [nome, node] of [
      ['sobre', <SobrePage key="sobre" />],
      ['privacidade', <PoliticaPage key="privacidade" />],
      ['termos', <TermosPage key="termos" />],
      ['contato', <ContatoPage key="contato" />],
    ] as const) {
      expect(markup(node), `marcador em ${nome}`).toContain('[PREENCHER PELO DONO]');
    }
  });
});

describe('404/500 — fronteiras de erro da raiz (docs/32)', () => {
  const erroFake = Object.assign(new Error('falha de teste'), { digest: 'abc' });

  it('error.tsx da raiz: mensagem amigável + recarregar, sem jargão', () => {
    const html = markup(<RaizError error={erroFake} reset={() => {}} />);
    expect(html).toContain('Algo deu errado');
    expect(html).toContain('Recarregar');
    expect(html).not.toContain('digest');
  });

  it('global-error.tsx: HTML completo próprio (html+body) com ação e link para o início', () => {
    const html = markup(<GlobalError error={erroFake} reset={() => {}} />);
    expect(html).toContain('<html');
    expect(html).toContain('lang="pt-BR"');
    expect(html).toContain('Ir para o início');
    expect(html).toContain('Tentar de novo');
  });
});
