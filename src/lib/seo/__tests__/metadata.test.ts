/**
 * Contrato de metadata para TODAS as rotas indexáveis (docs/18 §1.2/§1.5/
 * §1.7, etapa B), parametrizado pelas modalidades HABILITADAS
 * (`listEnabled()`; ressalva 2 do manager) com `Draw` REAL de fixture.
 *
 * - title ≤ 60, description ≤ 155 (§1.2) — e Zod valida;
 * - tudo derivado do Draw real (S1–S3); nada promete prêmio;
 * - canonical ABSOLUTA a partir de SITE_URL (D62) — nunca Host header;
 * - robots: `index`; `noindex,follow` p. ≥ 2 (D57); `noindex` em parcial
 *   (§8.1/D28) e unavailable;
 * - OG (pt_BR, siteName) + Twitter `summary_large_image` em todas (§1.7);
 * - title/description ÚNICOS por rota e modalidade (docs/18 §8.1).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Draw } from '../../../lotteries/core/types';
import { listEnabled } from '../../../lotteries/core/registry';
import type { LotteryId } from '../../../lotteries/core/types';
import {
  PageMetadataSchema,
  contestMetadata,
  historyMetadata,
  hubMetadata,
  unavailableMetadata,
  type PageMetadata,
} from '../metadata';
import { realEnabledDraws, realDraw } from './real-draws';

const SITE_URL = 'https://portal-loterias.example';

describe('metadata por rota — parametrizado por listEnabled() com Draw REAL', () => {
  const enabled = listEnabled();
  const draws = realEnabledDraws();

  beforeEach(() => {
    process.env.SITE_URL = SITE_URL;
  });

  afterEach(() => {
    delete process.env.SITE_URL;
  });

  it('HUB: título/descrição do último concurso real, dentro dos limites (§1.2)', () => {
    for (const { mod, draw } of draws) {
      const meta = hubMetadata(mod, draw);
      const parsed = PageMetadataSchema.safeParse(meta);
      expect(parsed.success, `${mod.slug}: ${String(parsed.error).slice(0, 160)}`).toBe(true);
      expect(meta.title, mod.slug).toBe(`Resultado da ${mod.name} hoje — concurso ${draw.contest}`);
      expect(meta.title.length, mod.slug).toBeLessThanOrEqual(60);
      expect(meta.description).toContain(
        draw.numbers.map((n) => String(n).padStart(2, '0')).join(' '),
      );
      expect(meta.description).toContain('Confira seus jogos online grátis');
      expect(meta.description.length, `${mod.slug}: ${meta.description}`).toBeLessThanOrEqual(155);
      expect(meta.robots).toBe('index');
    }
  });

  it('CONCURSO: dezenas + faixa 1 (acumulou/ganhadores) + próximo concurso (§1.2)', () => {
    for (const { mod, draw } of draws) {
      const meta = contestMetadata(mod, draw);
      expect(PageMetadataSchema.safeParse(meta).success, mod.slug).toBe(true);
      expect(meta.title).toBe(
        `${mod.name} ${draw.contest}: resultado de ${draw.drawDate.split('-').reverse().join('/')}`,
      );
      expect(meta.title.length, mod.slug).toBeLessThanOrEqual(60);
      expect(meta.description).toContain(
        draw.numbers.map((n) => String(n).padStart(2, '0')).join(' '),
      );
      // faixa 1 real do Draw: acumulou OU ganhadores — nunca ambos nem inventado:
      const faixa1 = draw.prizes.find((p) => p.tier === 1);
      if (faixa1 !== undefined && faixa1.winners > 0) {
        expect(meta.description).toContain('na faixa principal');
        expect(meta.description).toContain(
          faixa1.winners === 1 ? '1 ganhador' : `${faixa1.winners} ganhadores`,
        );
        expect(meta.description).not.toContain('acumulou');
      } else {
        expect(meta.description).toContain('acumulou');
      }
      if (draw.nextContest !== undefined) {
        expect(meta.description).toContain(`próximo concurso ${draw.nextContest}`);
      }
      expect(meta.description.length, `${mod.slug}: ${meta.description}`).toBeLessThanOrEqual(155);
    }
  });

  it('CONCURSO parcial → `noindex` (§8.1/D28), sem ganhadores inventados', () => {
    const mod = { name: 'Mega-Sena', slug: 'mega-sena' };
    const draw = { ...realDraw('megasena'), status: 'parcial' as const, prizes: [] };
    const meta = contestMetadata(mod, draw as unknown as Draw);
    expect(meta.robots).toBe('noindex');
    expect(meta.description).toContain('rateio em apuração');
    expect(meta.description).not.toContain('ganhador');
    expect(meta.description).not.toContain('acumulou');
  });

  it('HISTÓRICO p.1 indexável com intervalo de datas REAL; p.2+ `noindex,follow` (D57)', () => {
    for (const { mod, draw } of draws) {
      const p1 = historyMetadata(mod, {
        page: 1,
        firstContest: Math.max(1, draw.contest - 19),
        lastContest: draw.contest,
        firstDrawDate: '2026-10-01',
        lastDrawDate: draw.drawDate,
      });
      expect(p1.robots).toBe('index');
      expect(p1.title).toBe(`Histórico de resultados da ${mod.name}`);
      expect(p1.title.length).toBeLessThanOrEqual(60);
      expect(p1.description).toContain(
        `Concursos ${draw.contest} a ${Math.max(1, draw.contest - 19)}`,
      );
      expect(p1.description.length).toBeLessThanOrEqual(155);

      const p2 = historyMetadata(mod, {
        page: 2,
        lastContest: draw.contest - 20,
        firstContest: draw.contest - 39,
      });
      expect(p2.robots).toBe('noindex,follow');
      expect(p2.canonical).toBe(`${SITE_URL}/${mod.slug}/historico/pagina/2`);
    }
  });

  it('UNAVAILABLE: `noindex` e nenhum número de concurso no título/descrição', () => {
    for (const { mod } of draws) {
      const meta = unavailableMetadata(mod, `/${mod.slug}`);
      expect(meta.robots).toBe('noindex');
      expect(meta.title).not.toMatch(/\d{4,}/); // sem concurso "parecendo resultado"
      expect(meta.description.length).toBeLessThanOrEqual(155);
    }
  });

  it('CANONICAL absoluta a partir de SITE_URL (D62); sem SITE_URL → relativa', () => {
    for (const { mod, draw } of draws) {
      const hub = hubMetadata(mod, draw);
      expect(hub.canonical).toBe(`${SITE_URL}/${mod.slug}`);
      expect(hub.openGraph.url).toBe(hub.canonical);
      const concurso = contestMetadata(mod, draw);
      expect(concurso.canonical).toBe(`${SITE_URL}/${mod.slug}/concurso/${draw.contest}`);
    }
    delete process.env.SITE_URL;
    const rel = hubMetadata({ name: 'Mega-Sena', slug: 'mega-sena' }, draws[0]!.draw);
    expect(rel.canonical).toBe('/mega-sena');
    process.env.SITE_URL = SITE_URL;
  });

  it('OG/Twitter em todas as rotas (§1.7, D60): pt_BR, siteName, summary_large_image', () => {
    for (const { mod, draw } of draws) {
      for (const meta of [hubMetadata(mod, draw), contestMetadata(mod, draw)]) {
        expect(meta.openGraph.locale).toBe('pt_BR');
        expect(meta.openGraph.siteName).toBe('Portal de Loterias');
        expect(meta.openGraph.type).toBe('website');
        expect(meta.openGraph.title).toBe(meta.title);
        expect(meta.openGraph.description).toBe(meta.description);
        expect(meta.twitter.card).toBe('summary_large_image');
        expect(meta.twitter.title).toBe(meta.title);
        expect(meta.twitter.description).toBe(meta.description);
      }
    }
  });

  it('UNICIDADE: title e description únicos por rota × modalidade (§8.1)', () => {
    const all: PageMetadata[] = [];
    for (const { mod, draw } of draws) {
      all.push(hubMetadata(mod, draw));
      all.push(contestMetadata(mod, draw));
      all.push(
        historyMetadata(mod, {
          page: 1,
          lastContest: draw.contest,
          firstContest: Math.max(1, draw.contest - 19),
          lastDrawDate: draw.drawDate,
          firstDrawDate: '2026-10-01',
        }),
      );
    }
    const titles = all.map((m) => m.title);
    const descriptions = all.map((m) => m.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it('GUARDA DE LIMITE: nome de modalidade futuro que estourar 60/155 falha no build', () => {
    const mod = { name: 'Modalidade com Nome Excessivamente Comprido Para SEO', slug: 'longa' };
    expect(() => hubMetadata(mod, draws[0]!.draw)).toThrow(RangeError);
  });

  it('só modalidades HABILITADAS entram no contrato (4 hoje; regra do manager)', () => {
    expect(enabled.map((m) => m.id)).toEqual<LotteryId[]>([
      'megasena',
      'lotofacil',
      'quina',
      'lotomania',
    ]);
  });
});
