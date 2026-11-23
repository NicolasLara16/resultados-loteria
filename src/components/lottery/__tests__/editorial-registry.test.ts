import { describe, expect, it } from 'vitest';

import {
  EDITORIAL_HOLD,
  EDITORIAL_NOVAS,
  EDITORIAL_PAGES,
  editorialPageState,
  editorialReport,
  editorialRoute,
  editorialSitemapPaths,
  editorialHeld,
  isEditorialPublished,
} from '../editorial-registry';
import { EDITORIAL_PAGES as CORE_PAGES } from '@/lotteries/core/editorial';
import { listEnabled } from '@/lotteries/core/registry';

/**
 * Etapa 4C/E marco 1 (docs/18 §4 linha 9, docs/19 §2.2, D65): o registro
 * editorial deriva `published` de `evaluatePublication` (4B) e aplica o HOLD
 * temporário da ressalva V2 — única fonte do bloqueio, comentada e testada.
 */

const IDS = listEnabled().map((m) => m.id);

describe('HOLD temporário (ressalva V2 do adm-design)', () => {
  it('é uma constante única com EXATAMENTE as 3 páginas em correção', () => {
    expect(EDITORIAL_HOLD).toHaveLength(3);
    expect(EDITORIAL_HOLD).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ lottery: 'megasena', page: 'hub' }),
        expect.objectContaining({ lottery: 'megasena', page: 'calendario-de-sorteios' }),
        expect.objectContaining({ lottery: 'quina', page: 'como-conferir' }),
      ]),
    );
    // Cada entrada tem motivo rastreável à correção V2.
    for (const h of EDITORIAL_HOLD) {
      expect(h.motivo).toContain('V2');
      expect(h.motivo).toContain('adm-design');
    }
  });

  it('as páginas retidas derivam published=false e held=true, MESMO sendo aprovadas na 4B', () => {
    for (const h of EDITORIAL_HOLD) {
      // A copy 4B em si está aprovada (sem erros de validação):
      expect(editorialReport(h.lottery, h.page)?.errors ?? []).not.toContain(
        expect.stringContaining('volume insuficiente'),
      );
      const state = editorialPageState(h.lottery, h.page);
      expect(state.held).toBe(true);
      expect(state.published).toBe(false);
      expect(state.errors).toEqual(['HOLD (ressalva V2 do adm-design): trecho em correção']);
      expect(isEditorialPublished(h.lottery, h.page)).toBe(false);
    }
  });

  it('não há HOLD para modalidade fora de listEnabled() (escopo = 4 habilitadas)', () => {
    for (const h of EDITORIAL_HOLD) {
      expect(IDS).toContain(h.lottery);
    }
  });
});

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

  it('as 25 páginas SEM HOLD ficam publicadas; nenhuma delas relata o HOLD', () => {
    let publicadas = 0;
    for (const lottery of IDS) {
      for (const page of CORE_PAGES) {
        if (editorialHeld(lottery, page)) continue;
        const state = editorialPageState(lottery, page);
        expect(state.published, `${lottery}/${page}`).toBe(true);
        expect(state.held).toBe(false);
        expect(state.errors).toEqual([]);
        publicadas += 1;
      }
    }
    expect(publicadas).toBe(IDS.length * CORE_PAGES.length - EDITORIAL_HOLD.length);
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

  it('sitemapPaths: TODAS as publicadas (p. 6 não-concurso), sem as 3 do HOLD', () => {
    const paths = editorialSitemapPaths();
    // 7 páginas × 4 modalidades, menos os concursos (rota própria por número)
    // = 6×4 = 24, menos as 3 do HOLD (Mega hub + Mega calendário + Quina
    // como-conferir) = 21.
    expect(paths).toHaveLength(6 * 4 - EDITORIAL_HOLD.length);
    for (const path of paths) {
      expect(path).not.toContain('/concurso');
    }
    // As 3 do HOLD estão FORA do sitemap:
    expect(paths).not.toContain('/mega-sena'); // hub do Mega em HOLD
    expect(paths).not.toContain('/mega-sena/calendario-de-sorteios');
    expect(paths).not.toContain('/quina/como-conferir');
    // E as publicadas seguem presentes:
    expect(paths).toContain('/mega-sena/como-conferir'); // HOLD da Quina não é da Mega
    expect(paths).toContain('/lotomania/como-jogar');
    expect(paths).toContain('/quina'); // hub da Quina publicado (só o Mega está em HOLD)
  });
});
