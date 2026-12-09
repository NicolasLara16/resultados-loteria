/**
 * Testes do sitemap (D35, docs/12 §5.4; F3 do docs/14): modalidade
 * habilitada SEM dados reais NÃO entra no sitemap (hub/conferir/histórico/
 * concursos); com dados reais, todas as páginas entram.
 *
 * O `DrawService` lê de `DATA_DIR` (env, memoizado por diretório): cada caso
 * aponta o env para um snapshot REAL construído por `buildE2eSnapshot`
 * (fixtures 3080–3084) ou para um diretório vazio. Sem rede externa.
 * `SITE_URL` não é definido: as URLs saem relativas (BASE_URL = ''), que é o
 * que o sitemap produz sem env — o filtro D35 é o que se valida aqui.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import sitemap from '../sitemap';
import { buildE2eSnapshot } from '../../../tests/support/build-e2e-snapshot';

let dir: string | null = null;
const previousDataDir = process.env.DATA_DIR;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'loterias-sitemap-'));
});

afterEach(() => {
  if (previousDataDir === undefined) {
    delete process.env.DATA_DIR;
  } else {
    process.env.DATA_DIR = previousDataDir;
  }
  if (dir !== null) {
    rmSync(dir, { recursive: true, force: true });
    dir = null;
  }
});

describe('sitemap — filtro D35 (docs/12 §5.4)', () => {
  it('SEM dados: só as páginas fixas + editoriais publicadas (D65); nenhuma página de DADOS vazia', async () => {
    // DATA_DIR vazio (sem snapshot): getLatest/allContests → unavailable/[].
    // 4C/E: as páginas EDITORIAIS não dependem do snapshot (D65) e entram
    // normalmente (as 20, sem HOLD); as de DADOS continuam de fora (D35).
    process.env.DATA_DIR = dir!;
    const entradas = await sitemap();
    const urls = entradas.map((e) => e.url);
    expect(urls).toEqual([
      '/',
      '/sobre',
      '/politica-de-privacidade',
      '/termos-de-uso',
      '/contato',
      '/mega-sena/como-jogar',
      '/mega-sena/como-conferir',
      '/mega-sena/regras-e-premiacao',
      '/mega-sena/calendario-de-sorteios',
      '/mega-sena/perguntas-frequentes',
      '/lotofacil/como-jogar',
      '/lotofacil/como-conferir',
      '/lotofacil/regras-e-premiacao',
      '/lotofacil/calendario-de-sorteios',
      '/lotofacil/perguntas-frequentes',
      '/quina/como-jogar',
      '/quina/como-conferir',
      '/quina/regras-e-premiacao',
      '/quina/calendario-de-sorteios',
      '/quina/perguntas-frequentes',
      '/lotomania/como-jogar',
      '/lotomania/como-conferir',
      '/lotomania/regras-e-premiacao',
      '/lotomania/calendario-de-sorteios',
      '/lotomania/perguntas-frequentes',
    ]);
    // A asserção explícita do D35: nada de hub/conferir/histórico/concurso
    // (páginas de DADOS) — mesmo com a modalidade listada:
    for (const sufixo of ['', '/conferir', '/historico', '/concurso/3084']) {
      expect(urls).not.toContain(`/mega-sena${sufixo}`);
      expect(urls).not.toContain(`/lotomania${sufixo}`);
    }
    // Sem HOLD: as 20 rotas editoriais entram (5 × 4 modalidades).
    expect(urls.filter((u) => /\/(como-|regras-|calendario-|perguntas-)/.test(u))).toHaveLength(20);
  });

  it('COM dados reais: hub, conferir, histórico e TODOS os concursos entram', async () => {
    await buildE2eSnapshot(dir!);
    process.env.DATA_DIR = dir!;
    const entradas = await sitemap();
    const urls = entradas.map((e) => e.url);
    // Páginas da modalidade com dados (D2/D35):
    expect(urls).toContain('/mega-sena');
    expect(urls).toContain('/mega-sena/conferir');
    expect(urls).toContain('/mega-sena/historico');
    // Todos os concursos reais do snapshot (3080–3084), com lastmod real:
    for (const contest of [3080, 3081, 3082, 3083, 3084]) {
      const concurso = entradas.find((e) => e.url === `/mega-sena/concurso/${contest}`);
      expect(concurso, `concurso ${contest} no sitemap`).toBeTruthy();
      // lastmod = data REAL do sorteio (docs/03 §4).
      expect(concurso?.lastModified, `lastmod do ${contest}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    // O 3084 leva a data REAL do sorteio (fixture 3084: 10/11/2026).
    expect(entradas.find((e) => e.url === '/mega-sena/concurso/3084')?.lastModified).toBe(
      '2026-11-10',
    );
    // Quina (PR D34): mesma regra, com o concurso real 7164 do snapshot.
    expect(urls).toContain('/quina');
    expect(urls).toContain('/quina/conferir');
    expect(urls).toContain('/quina/historico');
    expect(urls).toContain('/quina/concurso/7164');
    expect(entradas.find((e) => e.url === '/quina/concurso/7164')?.lastModified).toBe('2026-11-10');
    // Lotofácil (PR 2 do 3.1-5): mesma regra, com o concurso real 3826.
    expect(urls).toContain('/lotofacil');
    expect(urls).toContain('/lotofacil/conferir');
    expect(urls).toContain('/lotofacil/historico');
    expect(urls).toContain('/lotofacil/concurso/3826');
    expect(entradas.find((e) => e.url === '/lotofacil/concurso/3826')?.lastModified).toBe(
      '2026-11-10',
    );
    // Lotomania (PR 3 do 3.1-5): mesma regra, com o concurso real 2997.
    expect(urls).toContain('/lotomania');
    expect(urls).toContain('/lotomania/conferir');
    expect(urls).toContain('/lotomania/historico');
    expect(urls).toContain('/lotomania/concurso/2997');
    expect(entradas.find((e) => e.url === '/lotomania/concurso/2997')?.lastModified).toBe(
      '2026-11-09',
    );
    // Página 1 do histórico paginado NÃO duplica (canonical é /historico).
    expect(urls.some((u) => u.includes('/historico/pagina/'))).toBe(false);
  });

  it('institucionais e home SEMPRE presentes, com ou sem dados', async () => {
    process.env.DATA_DIR = dir!;
    const semDados = (await sitemap()).map((e) => e.url);
    await buildE2eSnapshot(dir!);
    // novo diretório para não reusar o cache do service por sha/mtime:
    const dir2 = mkdtempSync(join(tmpdir(), 'loterias-sitemap-'));
    try {
      await buildE2eSnapshot(dir2);
      process.env.DATA_DIR = dir2;
      const comDados = (await sitemap()).map((e) => e.url);
      for (const url of semDados) {
        expect(comDados).toContain(url);
      }
      expect(comDados.length).toBeGreaterThan(semDados.length);
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }
  });
});
