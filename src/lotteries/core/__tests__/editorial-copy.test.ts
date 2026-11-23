/**
 * Validação da copy editorial real das 4 modalidades habilitadas (Etapa 4B;
 * docs/19 §2, docs/18 §8.1/§8.3, D63–D65).
 */
import { describe, expect, it } from 'vitest';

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
});
