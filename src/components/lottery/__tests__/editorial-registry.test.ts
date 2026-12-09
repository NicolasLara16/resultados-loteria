import { describe, expect, it } from 'vitest';

import {
  EDITORIAL_NOVAS,
  EDITORIAL_PAGES,
  editorialPageState,
  editorialReport,
  editorialRoute,
  editorialSitemapPaths,
  isEditorialPublished,
} from '../editorial-registry';
import { EDITORIAL_PAGES as CORE_PAGES } from '@/lotteries/core/editorial';
import { listEnabled } from '@/lotteries/core/registry';

/**
 * Etapa 4C/E marco 1 (docs/18 §4 linha 9, docs/19 §2.2, D65): o registro
 * editorial deriva `published` de `evaluatePublication` (4B). O HOLD
 * temporário da ressalva V2 foi removido após o fecho da V2 (ed8b16e).
 */

const IDS = listEnabled().map((m) => m.id);

describe('derivação published (D65) sobre a copy 4B', () => {
  it('as 28 páginas da 4B são todas aprovadas por evaluatePublication (sem HOLD)', () => {
    for (const lottery of IDS) {
      for (const page of CORE_PAGES) {
        const report = editorialReport(lottery, page);
        expect(report, `${lottery}/${page}`).toBeDefined();
        expect(report!.published, `${lottery}/${page}`).toBe(true);
        expect(report!.words).toBeGreaterThanOrEqual(report!.minWords);
      }
    }
  });

  it('sem HOLD (removido após o fecho da V2, ed8b16e): as 28 páginas ficam publicadas', () => {
    let publicadas = 0;
    for (const lottery of IDS) {
      for (const page of CORE_PAGES) {
        const state = editorialPageState(lottery, page);
        expect(state.published, `${lottery}/${page}`).toBe(true);
        expect(state.errors).toEqual([]);
        expect(isEditorialPublished(lottery, page)).toBe(true);
        publicadas += 1;
      }
    }
    expect(publicadas).toBe(28);
  });

  it('cobre TODAS as páginas do contrato (7 pilares) para as 4 habilitadas', () => {
    expect(CORE_PAGES).toEqual(EDITORIAL_PAGES);
    for (const lottery of IDS) {
      for (const page of CORE_PAGES) {
        expect(editorialPageState(lottery, page).minWords).toBeGreaterThan(0);
      }
    }
  });
});

describe('rotas canônicas das páginas editoriais (docs/19 §2.2)', () => {
  it('as 5 rotas NOVAS têm path /{slug}/{pagina} e hub/concurso mantêm os existentes', () => {
    expect(EDITORIAL_NOVAS).toHaveLength(5);
    expect(editorialRoute('mega-sena', 'como-jogar')).toBe('/mega-sena/como-jogar');
    expect(editorialRoute('lotomania', 'perguntas-frequentes')).toBe(
      '/lotomania/perguntas-frequentes',
    );
    expect(editorialRoute('mega-sena', 'hub')).toBe('/mega-sena');
    expect(editorialRoute('quina', 'concurso')).toBe('/quina/concurso');
  });

  it('sitemapPaths: só as 5 rotas NOVAS publicadas; hub/concurso ficam no filtro D35 de dados', () => {
    const paths = editorialSitemapPaths();
    // 5 rotas NOVAS × 4 modalidades = 20 (sem HOLD). O hub/concurso NÃO
    // entram aqui: são páginas de DADOS (D35 filtra por concursos existentes).
    expect(paths).toHaveLength(5 * 4);
    for (const path of paths) {
      expect(path).not.toBe('/mega-sena'); // hub = página de dados (D35)
      expect(path).not.toContain('/concurso');
    }
    // As antigas do HOLD agora estão no sitemap:
    expect(paths).toContain('/mega-sena/calendario-de-sorteios');
    expect(paths).toContain('/quina/como-conferir');
    expect(paths).toContain('/lotomania/como-jogar');
    expect(paths).toContain('/lotomania/perguntas-frequentes');
  });
});
