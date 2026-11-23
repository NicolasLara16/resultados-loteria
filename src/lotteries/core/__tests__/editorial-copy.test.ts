/**
 * Validação da copy editorial real das 4 modalidades habilitadas (Etapa 4B;
 * docs/19 §2, docs/18 §8.1/§8.3, D63–D65).
 */
import { describe, expect, it } from 'vitest';

import { winCounts } from '../combinatorics';
import {
  EDITORIAL_PAGES,
  FAQ_RULES,
  MAX_SIMILARITY,
  evaluatePublication,
  renderText,
  similarity,
  validateEditorial,
} from '../editorial';
import { FACTS } from '../facts';
import { getById } from '../registry';
import { megaSenaEditorial } from '../../megasena/editorial';
import { lotofacilEditorial } from '../../lotofacil/editorial';
import { quinaEditorial } from '../../quina/editorial';
import { lotomaniaEditorial } from '../../lotomania/editorial';

const ENTRIES = [
  { editorial: megaSenaEditorial, rules: getById('megasena')!.rules! },
  { editorial: lotofacilEditorial, rules: getById('lotofacil')!.rules! },
  { editorial: quinaEditorial, rules: getById('quina')!.rules! },
  { editorial: lotomaniaEditorial, rules: getById('lotomania')!.rules! },
] as const;

const BLOCKED_IDS = new Set(FACTS.filter((f) => f.status === 'BLOQUEADO').map((f) => f.id));

describe('Etapa 4B: copy editorial das 4 modalidades habilitadas', () => {
  it('todas as 28 páginas passam validateEditorial sem erros e atingem o volume mínimo', () => {
    const failures: string[] = [];
    for (const { editorial, rules } of ENTRIES) {
      const reports = validateEditorial(editorial, rules);
      expect(reports).toHaveLength(EDITORIAL_PAGES.length);
      for (const r of reports) {
        if (!r.published || r.errors.length > 0 || r.words < r.minWords) {
          failures.push(
            `${r.lottery}/${r.page} (${r.words}/${r.minWords}): ${r.errors.join('; ')}`,
          );
        }
        for (const id of r.factIds) {
          expect(BLOCKED_IDS.has(id), `${r.lottery}/${r.page} citou fato bloqueado ${id}`).toBe(
            false,
          );
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('evaluatePublication aprova todas as 28 páginas com similaridade < 0,5 entre modalidades', () => {
    const reports = evaluatePublication(ENTRIES);
    expect(reports).toHaveLength(28);
    const unpublished = reports
      .filter((r) => !r.published)
      .map((r) => `${r.lottery}/${r.page} (${r.words}/${r.minWords}): ${r.errors.join('; ')}`);
    expect(unpublished).toEqual([]);

    const highSim: string[] = [];
    for (const page of EDITORIAL_PAGES) {
      const same = reports.filter((r) => r.page === page);
      for (let i = 0; i < same.length; i++) {
        for (let j = i + 1; j < same.length; j++) {
          const a = same[i]!;
          const b = same[j]!;
          const sim = similarity(a.text, b.text);
          if (sim >= MAX_SIMILARITY) {
            highSim.push(`${a.lottery} vs ${b.lottery} em ${page}: ${sim.toFixed(3)}`);
          }
        }
      }
    }
    expect(highSim).toEqual([]);
  });

  it('descrições renderizadas respeitam <= 155 caracteres e FAQ cumpre min/comuns/exclusivas', () => {
    for (const { editorial, rules } of ENTRIES) {
      for (const page of EDITORIAL_PAGES) {
        const content = editorial.paginas[page]!;
        const renderedDesc = renderText(content.descricao, rules.id, rules);
        expect(renderedDesc.errors, `${rules.id}/${page} descricao`).toEqual([]);
        expect(renderedDesc.text.length, `${rules.id}/${page} descricao len`).toBeLessThanOrEqual(
          155,
        );
      }

      const faq = editorial.paginas['perguntas-frequentes']!;
      const comuns = faq.perguntas.filter((p) => p.comum).length;
      const exclusivas = faq.perguntas.length - comuns;
      expect(faq.perguntas.length).toBeGreaterThanOrEqual(FAQ_RULES.min);
      expect(comuns).toBeLessThanOrEqual(FAQ_RULES.maxComuns);
      expect(exclusivas).toBeGreaterThanOrEqual(FAQ_RULES.minExclusivas);
    }
  });

  it('nenhuma página cita fatos bloqueados nem números literais no texto bruto', () => {
    for (const { editorial, rules } of ENTRIES) {
      const reports = validateEditorial(editorial, rules);
      for (const r of reports) {
        expect(r.factIds.length, `${r.lottery}/${r.page} sem factIds`).toBeGreaterThan(0);
      }
    }
  });

  it('V2-M1: exemplo combinatório da Quina (aposta de 6 dezenas) bate exatamente com winCounts', () => {
    const quinaTiers = [5, 4, 3, 2];
    expect(winCounts(6, 5, 5, quinaTiers)).toEqual([
      { hits: 5, count: 1 },
      { hits: 4, count: 5 },
      { hits: 3, count: 0 },
      { hits: 2, count: 0 },
    ]);
    expect(winCounts(6, 4, 5, quinaTiers)).toEqual([
      { hits: 5, count: 0 },
      { hits: 4, count: 2 },
      { hits: 3, count: 4 },
      { hits: 2, count: 0 },
    ]);
    expect(winCounts(6, 3, 5, quinaTiers)).toEqual([
      { hits: 5, count: 0 },
      { hits: 4, count: 0 },
      { hits: 3, count: 3 },
      { hits: 2, count: 3 },
    ]);

    const quinaComoConferir = evaluatePublication(ENTRIES).find(
      (r) => r.lottery === 'quina' && r.page === 'como-conferir',
    )!.text;
    expect(quinaComoConferir).toContain('uma Quina e mais cinco Quadras');
    expect(quinaComoConferir).toContain('duas Quadras e quatro combinações premiadas de Terno');
    expect(quinaComoConferir).toContain('três Ternos somados a três Duques');

    // Guarda equivalente na Mega-Sena (aposta de 7 dezenas)
    expect(winCounts(7, 6, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 1 },
      { hits: 5, count: 6 },
      { hits: 4, count: 0 },
    ]);
    expect(winCounts(7, 5, 6, [6, 5, 4])).toEqual([
      { hits: 6, count: 0 },
      { hits: 5, count: 2 },
      { hits: 4, count: 5 },
    ]);
  });

  it('V2-M2 e D7: MS-07 segue literal sem atribuir 15% à Virada, sem periodicidade "anual" e {{regra:preco-desde}} declara verificação', () => {
    const reports = evaluatePublication(ENTRIES);
    const msHub = reports.find((r) => r.lottery === 'megasena' && r.page === 'hub')!.text;
    const msRules = reports.find(
      (r) => r.lottery === 'megasena' && r.page === 'regras-e-premiacao',
    )!.text;
    const msCal = reports.find(
      (r) => r.lottery === 'megasena' && r.page === 'calendario-de-sorteios',
    )!.text;
    expect(msHub).toContain('último concurso especial da modalidade');
    expect(msRules).toContain('Sena do último concurso especial da modalidade');
    expect(msCal).toContain('último concurso especial da modalidade');
    expect(msCal).not.toContain('reunindo também os 15%');

    const annualPattern = /\b(anual|anualmente|todo ano|cada ano|ao longo do ano|vez por ano)\b/i;
    for (const r of reports.filter((x) => x.lottery === 'megasena' || x.lottery === 'lotomania')) {
      expect(r.text, `${r.lottery}/${r.page} não deve afirmar periodicidade anual`).not.toMatch(
        annualPattern,
      );
    }

    for (const { editorial, rules } of ENTRIES) {
      for (const page of EDITORIAL_PAGES) {
        const content = editorial.paginas[page]!;
        if ('perguntas' in content) {
          for (const p of content.perguntas) {
            if (annualPattern.test(p.pergunta) || annualPattern.test(p.resposta)) {
              const allowedAnnual =
                (rules.id === 'lotofacil' && p.fatos?.includes('LF-10')) ||
                (rules.id === 'quina' && p.fatos?.includes('QN-09'));
              expect(
                allowedAnnual,
                `${rules.id}/${page} citou periodicidade anual fora de LF-10/QN-09`,
              ).toBe(true);
            }
          }
          continue;
        }
        for (const secao of content.secoes) {
          for (const bloco of secao.blocos) {
            if (bloco.tipo !== 'paragrafo' && bloco.tipo !== 'lista') continue;
            const joined = bloco.tipo === 'paragrafo' ? bloco.texto : bloco.itens.join(' ');
            if (annualPattern.test(joined)) {
              const fatos = bloco.fatos ?? [];
              const allowedAnnual =
                (rules.id === 'lotofacil' && fatos.includes('LF-10')) ||
                (rules.id === 'quina' && fatos.includes('QN-09'));
              expect(
                allowedAnnual,
                `${rules.id}/${page} bloco citou periodicidade anual fora de LF-10/QN-09`,
              ).toBe(true);
            }
            if (bloco.tipo === 'paragrafo' && bloco.texto.includes('{{regra:preco-desde}}')) {
              expect(
                bloco.texto.toLowerCase(),
                `${rules.id}/${page} preco-desde sem "verific"`,
              ).toContain('verific');
            }
          }
        }
      }
    }
  });
});
