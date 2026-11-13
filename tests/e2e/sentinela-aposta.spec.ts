import { expect, type Page, test } from '@playwright/test';

/**
 * MEDIO-2 (reavaliação do auditor-seg): sentinela de PRIVACIDADE da aposta
 * nas DUAS rotas de conferência (`/conferir` e `/mega-sena/conferir`).
 *
 * Em ambas: navegação de documento a partir de página informativa, marcação
 * de uma aposta sentinela REAL (dezenas que NÃO são as do concurso 3084 →
 * 0 acertos, determinístico) e verificação de que NADA da aposta sai do
 * navegador:
 * - TODA requisição interceptada: URL completa (com hash), método,
 *   postData, beacon/sendBeacon/fetch/XHR (nenhum POST/PUT), WebSocket;
 * - nenhum host terceiro;
 * - nenhuma dezena da sentinela em URL, corpo, hash, console, storage,
 *   cookies, IndexedDB ou CacheStorage;
 * - navegação informativa → conferir → informativa → voltar: documento novo
 *   e aposta ZERADA (nada restaurado de bfcache/storage).
 */

const SENTINELA = [7, 13, 21, 34, 48, 55]; // dezenas de teste (fora do 3084)
const FORMAS_SENTINELA = [
  '7, 13, 21, 34, 48, 55',
  '[7, 13, 21, 34, 48, 55]',
  '[7,13,21,34,48,55]',
  'dezena=7',
  'dezenas=7',
  'bet=',
];
const HOST_LOCAL = '127.0.0.1';

interface Rastro {
  metodo: string;
  url: string;
  postData: string | null;
  tipo: string;
}

function monitorar(page: Page, rastro: Rastro[], hosts: Set<string>, consoleSuspeito: string[]) {
  // Toda requisição da página E do contexto (service workers, prefetch...).
  const capturar = (req: import('@playwright/test').Request, tipo: string) => {
    rastro.push({ metodo: req.method(), url: req.url(), postData: req.postData(), tipo });
    const host = new URL(req.url()).hostname;
    if (host !== HOST_LOCAL) hosts.add(host);
  };
  page.on('request', (req) => capturar(req, 'request'));
  page.context().on('request', (req) => capturar(req, 'context'));
  page.on('websocket', (ws) =>
    rastro.push({ metodo: 'WS', url: ws.url(), postData: null, tipo: 'websocket' }),
  );
  page.on('console', (msg) => consoleSuspeito.push(`${msg.type()}: ${msg.text()}`));
  page.on('pageerror', (err) => consoleSuspeito.push(`pageerror: ${String(err)}`));
}

/** Nada do rastro pode conter dezenas da sentinela ou sair para terceiros. */
function auditarRastro(rastro: Rastro[], hosts: Set<string>, consoleSuspeito: string[]) {
  for (const r of rastro) {
    // Nenhuma escrita para o servidor: a aposta nunca é enviada (P1).
    expect(r.metodo, `${r.metodo} ${r.url}`).not.toMatch(/^(POST|PUT|PATCH)$/);
    expect(r.postData, `corpo em ${r.metodo} ${r.url}`).toBeNull();
    // Nenhuma dezena sentinela na URL/corpo/hash.
    for (const forma of FORMAS_SENTINELA) {
      expect(`${r.url} ${r.postData ?? ''}`, `sentinela em ${r.metodo} ${r.url}`).not.toContain(
        forma,
      );
    }
  }
  expect([...hosts], 'hosts de terceiros').toEqual([]);
  for (const linha of consoleSuspeito) {
    for (const forma of FORMAS_SENTINELA) {
      expect(linha, `sentinela no console: ${linha}`).not.toContain(forma);
    }
  }
}

async function auditarArmazenamento(page: Page, rotulo: string) {
  const estado = await page.evaluate(async () => {
    const dbs = 'databases' in indexedDB ? await window.indexedDB.databases() : [];
    return {
      local: { ...window.localStorage },
      session: { ...window.sessionStorage },
      cookies: document.cookie,
      idb: dbs.map((d) => d.name),
      caches: await caches.keys(),
    };
  });
  // Nenhum dado da aposta persistido (P1/D4): storage vazio na rota limpa.
  expect(estado.local, `${rotulo}: localStorage`).toEqual({});
  expect(estado.session, `${rotulo}: sessionStorage`).toEqual({});
  expect(estado.cookies, `${rotulo}: cookies`).toBe('');
  expect(estado.idb, `${rotulo}: IndexedDB`).toEqual([]);
  expect(estado.caches, `${rotulo}: CacheStorage`).toEqual([]);
}

async function marcarSentinela(page: Page) {
  for (const d of SENTINELA) {
    await page.getByRole('checkbox', { name: `Dezena ${d}` }).click();
  }
  // 0 acertos contra o concurso real: resultado determinístico.
  await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
}

test.describe('MEDIO-2: sentinela de aposta nas duas rotas de conferência', () => {
  for (const rota of ['/conferir', '/mega-sena/conferir']) {
    test(`nenhum vazamento com aposta sentinela em ${rota}`, async ({ page }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      // Navegação de DOCUMENTO a partir de página informativa (CTA da home).
      await page.goto('/');
      await marcarDocumentoSuporte(page);
      const cta = page
        .locator('main a', {
          hasText: rota === '/mega-sena/conferir' ? 'Conferir Mega-Sena' : 'Conferir apostas',
        })
        .first();
      await Promise.all([page.waitForURL(rota), cta.click()]);
      await expect(page).toHaveURL(`http://${HOST_LOCAL}:3000${rota}`);

      // Armazenamento já limpo ANTES de digitar qualquer coisa.
      await auditarArmazenamento(page, `${rota} pré-aposta`);

      // Aposta sentinela: 6 dezenas que NÃO estão no concurso real.
      await marcarSentinela(page);

      // Armazenamento DEPOIS da aposta: continua vazio (P1/D4).
      await auditarArmazenamento(page, `${rota} pós-aposta`);

      // Auditoria do rastro completo da sessão.
      auditarRastro(rastro, hosts, consoleSuspeito);
    });

    test(`navegação de documento e aposta zerada em ${rota}`, async ({ page }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      await page.goto('/');
      await marcarDocumentoSuporte(page);
      const cta =
        rota === '/mega-sena/conferir'
          ? page.locator('main a', { hasText: 'Conferir Mega-Sena' }).first()
          : page.locator('main a', { hasText: 'Conferir apostas' }).first();
      await Promise.all([page.waitForURL(rota), cta.click()]);
      await marcarSentinela(page);

      // De volta ao informativo (documento completo, B1/D21).
      const linkVolta = page.locator('nav[aria-label="Navegação principal"] a', {
        hasText: 'Mega-Sena',
      });
      await Promise.all([page.waitForURL('/mega-sena'), linkVolta.click()]);
      await marcarDocumentoSuporte(page);

      // Voltar/avançar: documento novo, sem bfcache (no-store) e SEM aposta.
      await Promise.all([page.waitForURL(rota), page.goBack()]);
      await marcarDocumentoSuporte(page);
      const contadorAposVoltar = await page
        .locator('aside[aria-label="Seu jogo"] b')
        .first()
        .textContent();
      expect(contadorAposVoltar, 'aposta restaurada após voltar (vazamento)').toBe('0');

      await auditarArmazenamento(page, `${rota} pós-voltar`);
      auditarRastro(rastro, hosts, consoleSuspeito);
    });
  }
});

/** Marca o documento atual (roving: sobrevive a transições SPA, some em reload). */
async function marcarDocumentoSuporte(page: Page) {
  await page.evaluate(() => {
    (window as unknown as Record<string, string>).__medio2 = 'marcado';
  });
}
