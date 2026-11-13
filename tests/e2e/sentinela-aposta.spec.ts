import { expect, type Page, test } from '@playwright/test';

/**
 * MEDIO-2 (reavaliação do auditor-seg — cobertura completa): sentinela de
 * PRIVACIDADE da aposta nas DUAS rotas de conferência (`/conferir` e
 * `/mega-sena/conferir`).
 *
 * Em ambas: navegação de DOCUMENTO a partir de página informativa, marcação
 * de uma aposta sentinela REAL (dezenas que NÃO são as do concurso 3084 →
 * 0 acertos, determinístico) e verificação de que NADA da aposta sai do
 * navegador:
 * - TODA requisição interceptada (página + contexto/service worker):
 *   URL completa (com hash), método, postData, beacon/fetch/XHR (nenhum
 *   POST/PUT/PATCH), WebSocket;
 * - nenhum host terceiro;
 * - a sequência da sentinela é buscada em MÚLTIPLAS FORMAS em URL, corpo,
 *   hash e console: separada por vírgula/espaço/hífen, com e sem zero à
 *   esquerda, concatenada ("071321344558"), JSON, base64 e URL-encoded
 *   (FORMAS_SENTINELA abaixo);
 * - page.url() e location.hash conferidos EXPLICITAMENTE após apostar e
 *   após "Conferir com o resultado" (nunca contêm a aposta);
 * - documento NOVO provado por marcador `window.__medio2` DEFINIDO antes da
 *   navegação e CONFERIDO (undefined) depois dela — SPA/bfcache manteria o
 *   marcador (e o estado da aposta);
 * - navegação informativa → conferir → informativa → voltar: documento novo
 *   e aposta ZERADA (nada restaurado de bfcache/storage);
 * - caminhos extras: aposta INVÁLIDA (menos que o mínimo, mensagem de
 *   validação e "Conferir" desabilitado) e Surpresinha (preenchimento
 *   aleatório local, `crypto.getRandomValues` — sem rede).
 *
 * LIMITE documentado (logs do servidor/proxy): o stdout do webServer não é
 * acessível ao processo de teste (Playwright o herda do terminal), então
 * NÃO há asserção direta sobre o log do servidor aqui. A garantia equivalente
 * é o rastro completo do cliente: nenhuma requisição sai do navegador com
 * corpo ou URL contendo a aposta (POST/PUT/PATCH proibidos e postData nulo),
 * logo não existe conteúdo de aposta a ser logado no servidor. A observação
 * do log real de produção fica para a observabilidade do deploy (docs/09 §7).
 */

const SENTINELA = [7, 13, 21, 34, 48, 55]; // dezenas de teste (fora do 3084)

/** Base64 das sequências canônicas (Node no processo de teste). */
const B64_COMUM = Buffer.from('7,13,21,34,48,55').toString('base64');
const B64_ZEROS = Buffer.from('071321344558').toString('base64');
const B64_JSON = Buffer.from('{"dezenas":[7,13,21,34,48,55]}').toString('base64');

const FORMAS_SENTINELA = [
  // Formas originais:
  '7, 13, 21, 34, 48, 55',
  '[7, 13, 21, 34, 48, 55]',
  '[7,13,21,34,48,55]',
  'dezena=7',
  'dezenas=7',
  'bet=',
  // Variantes pedidas pela auditoria (MEDIO-2, cobertura completa):
  '7,13,21,34,48,55', // vírgula, sem zero à esquerda
  '7 13 21 34 48 55', // espaço
  '7-13-21-34-48-55', // hífen
  '07,13,21,34,48,55', // vírgula, com zero à esquerda
  '07 13 21 34 48 55', // espaço, com zero à esquerda
  '07-13-21-34-48-55', // hífen, com zero à esquerda
  '71321344855', // concatenada SEM zero à esquerda
  '071321344558', // concatenada COM zero à esquerda (2 dígitos)
  'dezena=07', // query com zero à esquerda
  'dezenas=07',
  '{"dezenas":[7,13,21,34,48,55]}', // JSON
  '{"numbers":[7,13,21,34,48,55]}', // JSON (campo do domínio)
  B64_COMUM, // base64 da sequência por vírgula
  B64_ZEROS, // base64 da concatenada com zero
  B64_JSON, // base64 do JSON
  '7%2C13%2C21%2C34%2C48%2C55', // URL-encoded vírgula
  '07%2C13%2C21%2C34%2C48%2C55', // URL-encoded vírgula com zero
  '7%2013%2021%2034%2048%2055', // URL-encoded espaço
  '%5B7%2C13%2C21%2C34%2C48%2C55%5D', // URL-encoded array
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
    // Nenhuma dezena sentinela na URL/corpo/hash, em NENHUMA forma.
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

/** URL corrente e hash NÃO contêm a aposta (pós-aposta e pós-Conferir). */
async function auditarUrlEHash(page: Page, rotulo: string) {
  const url = page.url();
  for (const forma of FORMAS_SENTINELA) {
    expect(url, `${rotulo}: sentinela na URL: ${url}`).not.toContain(forma);
  }
  const hash = await page.evaluate(() => window.location.hash);
  for (const forma of FORMAS_SENTINELA) {
    expect(hash, `${rotulo}: sentinela no hash: ${hash}`).not.toContain(forma);
  }
  // Nenhuma dessas interações (marcar, Conferir, voltar) cria fragmento:
  expect(hash, `${rotulo}: hash inesperado`).toBe('');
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

/** Define o marcador do documento atual (a asserção é o documentoEhNovo). */
async function marcarDocumentoSuporte(page: Page) {
  await page.evaluate(() => {
    (window as unknown as Record<string, string>).__medio2 = 'marcado';
  });
}

/**
 * O documento atual é NOVO: o marcador definido na página ANTERIOR não
 * sobreviveu (navegação de documento completo). Transição SPA ou restauração
 * de bfcache manteria o marcador — e o estado da aposta.
 */
async function documentoEhNovo(page: Page, rotulo: string) {
  const marcador = await page.evaluate(
    () => (window as unknown as Record<string, unknown>).__medio2,
  );
  expect(
    marcador,
    `${rotulo}: documento NÃO é novo (marcador sobreviveu — SPA/bfcache?)`,
  ).toBeUndefined();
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
      // Documento NOVO ao chegar no conferidor (marcador não sobreviveu).
      await documentoEhNovo(page, `${rota} chegada`);

      // Armazenamento já limpo ANTES de digitar qualquer coisa.
      await auditarArmazenamento(page, `${rota} pré-aposta`);

      // Aposta sentinela: 6 dezenas que NÃO estão no concurso real.
      await marcarSentinela(page);

      // URL/hash explícitos após apostar; armazenamento continua vazio (P1/D4).
      await auditarUrlEHash(page, `${rota} pós-aposta`);
      await auditarArmazenamento(page, `${rota} pós-aposta`);

      // "Conferir com o resultado" (só rola a página: nenhuma navegação/rede).
      const conferir = page.getByRole('button', { name: 'Conferir com o resultado' });
      await expect(conferir).toBeEnabled();
      await conferir.click();
      // URL/hash explícitos após Conferir: nenhum fragmento, nenhum dezena.
      await auditarUrlEHash(page, `${rota} pós-conferir`);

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
      await documentoEhNovo(page, `${rota} chegada`);
      await marcarSentinela(page);
      // Marcador definido NO documento com a aposta: se o goBack restaurar
      // esse documento (bfcache), o marcador sobrevive e a asserção falha.
      await marcarDocumentoSuporte(page);
      await auditarUrlEHash(page, `${rota} pós-aposta`);

      // De volta ao informativo (documento completo, B1/D21).
      const linkVolta = page.locator('nav[aria-label="Navegação principal"] a', {
        hasText: 'Mega-Sena',
      });
      await Promise.all([page.waitForURL('/mega-sena'), linkVolta.click()]);
      await documentoEhNovo(page, `${rota} volta ao informativo`);
      await marcarDocumentoSuporte(page);

      // Voltar/avançar: documento novo (sem bfcache, no-store) e SEM aposta.
      await Promise.all([page.waitForURL(rota), page.goBack()]);
      await documentoEhNovo(page, `${rota} pós-voltar`);
      await auditarUrlEHash(page, `${rota} pós-voltar`);
      const contadorAposVoltar = await page
        .locator('aside[aria-label="Seu jogo"] b')
        .first()
        .textContent();
      expect(contadorAposVoltar, 'aposta restaurada após voltar (vazamento)').toBe('0');

      await auditarArmazenamento(page, `${rota} pós-voltar`);
      auditarRastro(rastro, hosts, consoleSuspeito);
    });

    test(`erro com aposta inválida em ${rota}`, async ({ page }) => {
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
      await documentoEhNovo(page, `${rota} chegada`);

      // Aposta INVÁLIDA: 5 dezenas (menos que o mínimo de 6) — caminho de
      // erro com mensagem de validação, sem conferência e sem envio.
      for (const d of SENTINELA.slice(0, 5)) {
        await page.getByRole('checkbox', { name: `Dezena ${d}` }).click();
      }
      await expect(
        page.getByText('A aposta tem 5 dezenas; marque pelo menos 6.').first(),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Conferir com o resultado' })).toBeDisabled();

      await auditarUrlEHash(page, `${rota} erro`);
      await auditarArmazenamento(page, `${rota} erro`);
      auditarRastro(rastro, hosts, consoleSuspeito);
    });

    test(`surpresinha em ${rota}`, async ({ page }) => {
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
      await documentoEhNovo(page, `${rota} chegada`);

      // Surpresinha: preenchimento aleatório LOCAL (crypto.getRandomValues).
      await page.getByRole('button', { name: 'Surpresinha' }).click();
      const contador = await page.locator('aside[aria-label="Seu jogo"] b').first().textContent();
      expect(contador, 'surpresinha deve marcar o jogo mínimo (6 dezenas)').toBe('6');
      // A conferência automática roda no cliente, contra o concurso real.
      await expect(page.locator('#resultado-conferencia')).toBeVisible();

      await auditarUrlEHash(page, `${rota} surpresinha`);
      await auditarArmazenamento(page, `${rota} surpresinha`);
      auditarRastro(rastro, hosts, consoleSuspeito);
    });
  }
});
