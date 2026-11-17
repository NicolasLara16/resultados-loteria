import { expect, type Page, test } from '@playwright/test';

/**
 * MEDIO-2 (reavaliação do auditor-seg — cobertura completa): sentinela de
 * PRIVACIDADE da aposta nas ROTAS DE CONFERÊNCIA, estendida no PR da Quina
 * (docs/15 §8.4 item 6) e no PR da Lotomania (PR 3 do 3.1-5): `/conferir`,
 * `/mega-sena/conferir`, `/quina/conferir`, `/lotofacil/conferir` e
 * `/lotomania/conferir`.
 *
 * Em todas: navegação de DOCUMENTO a partir da home, marcação de uma aposta
 * sentinela REAL (dezenas que NÃO são as do concurso do snapshot → 0 acertos)
 * e verificação de que NADA da aposta sai do navegador:
 * - TODA requisição interceptada (página + contexto/service worker):
 *   URL completa (com hash), método, postData, beacon/fetch/XHR, WebSocket;
 * - nenhum host terceiro;
 * - a sequência sentinela é buscada em MÚLTIPLAS FORMAS em URL, corpo, hash e
 *   console: vírgula/espaço/hífen, com e sem zero à esquerda, concatenada,
 *   JSON, base64 e URL-encoded;
 * - page.url() e location.hash conferidos explicitamente após apostar e após
 *   "Conferir com o resultado";
 * - documento NOVO provado por marcador `window.__medio2` definido na página
 *   anterior e ausente no conferidor (SPA/bfcache manteria o marcador);
 * - navegação informativa → conferir → informativa → voltar: documento novo
 *   e aposta ZERADA;
 * - caminhos extras: aposta INVÁLIDA e Surpresinha (local, crypto.getRandomValues).
 *
 * LIMITE documentado: o stdout do webServer não é acessível ao teste; a
 * garantia equivalente é o rastro do cliente (nenhuma requisição sai com corpo
 * ou URL contendo a aposta — POST/PUT/PATCH proibidos e postData nulo).
 */

interface RotaConfig {
  rota: string;
  /** Hub informativo de retorno (a home tem CTA por modalidade). */
  hub: string;
  /** Dezenas com 0 acertos contra o concurso real do snapshot. */
  sentinela: readonly number[];
  /** Mínimo de dezenas da modalidade. */
  min: number;
  /** Mensagem de validação para `min - 1` dezenas. */
  mensagemErro: string;
}

const ROTAS: readonly RotaConfig[] = [
  {
    rota: '/conferir',
    hub: '/mega-sena',
    sentinela: [7, 13, 21, 34, 48, 55],
    min: 6,
    mensagemErro: 'A aposta tem 5 dezenas; marque pelo menos 6.',
  },
  {
    rota: '/mega-sena/conferir',
    hub: '/mega-sena',
    sentinela: [7, 13, 21, 34, 48, 55],
    min: 6,
    mensagemErro: 'A aposta tem 5 dezenas; marque pelo menos 6.',
  },
  {
    rota: '/quina/conferir',
    hub: '/quina',
    // 7164 = 26,30,50,62,65 → nenhuma destas é sorteada (0 acertos).
    sentinela: [7, 13, 21, 34, 48],
    min: 5,
    mensagemErro: 'A aposta tem 4 dezenas; marque pelo menos 5.',
  },
  {
    rota: '/lotofacil/conferir',
    hub: '/lotofacil',
    // 3826 sorteia 15 das 25 dezenas: NENHUMA aposta válida (15 dezenas) tem
    // 0 acertos. Sentinela determinística: as 10 de fora + 5 sorteadas →
    // EXATAMENTE 5 acertos < 11 → "Não foi premiado" (faixas 15..11).
    sentinela: [4, 6, 7, 10, 11, 14, 16, 17, 20, 23, 1, 2, 3, 5, 8],
    min: 15,
    mensagemErro: 'A aposta tem 14 dezenas; marque pelo menos 15.',
  },
  {
    rota: '/lotomania/conferir',
    hub: '/lotomania',
    // 2997 sorteia 20 das 100 dezenas; as faixas premiam em 0 e 15–20 acertos
    // (P14). Sentinela determinística: 14 sorteadas + 36 de fora → EXATAMENTE
    // 14 acertos → nenhuma faixa (o buraco 1–14 do docs/12 §2.5).
    sentinela: [
      3, 9, 10, 11, 13, 17, 21, 30, 34, 35, 39, 45, 70, 73, 1, 2, 4, 5, 6, 7, 8, 12, 14, 15, 16, 18,
      19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 36, 37, 38, 40, 41, 42, 43, 44, 46, 47,
      48,
    ],
    min: 50,
    mensagemErro: 'A aposta tem 49 dezenas; marque exatamente 50.',
  },
];

const HOST_LOCAL = '127.0.0.1';

/** Todas as formas conhecidas da sequência sentinela (MEDIO-2, cobertura completa). */
function formasSentinela(numeros: readonly number[]): string[] {
  const csv = numeros.join(',');
  const zeros = numeros.map((n) => String(n).padStart(2, '0'));
  return [
    numeros.join(', '),
    `[${numeros.join(', ')}]`,
    `[${csv}]`,
    'dezena=7',
    'dezenas=7',
    'bet=',
    csv,
    numeros.join(' '),
    numeros.join('-'),
    zeros.join(','),
    zeros.join(' '),
    zeros.join('-'),
    numeros.join(''),
    zeros.join(''),
    'dezena=07',
    'dezenas=07',
    `{"dezenas":[${csv}]}`,
    `{"numbers":[${csv}]}`,
    Buffer.from(csv).toString('base64'),
    Buffer.from(zeros.join('')).toString('base64'),
    Buffer.from(`{"dezenas":[${csv}]}`).toString('base64'),
    '7%2C13%2C21%2C34%2C48',
    '07%2C13%2C21%2C34%2C48',
    '7%2013%2021%2034%2048',
    '%5B7%2C13%2C21%2C34%2C48%5D',
  ];
}

interface Rastro {
  metodo: string;
  url: string;
  postData: string | null;
  tipo: string;
}

function monitorar(page: Page, rastro: Rastro[], hosts: Set<string>, consoleSuspeito: string[]) {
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

function auditarRastro(
  rastro: Rastro[],
  hosts: Set<string>,
  consoleSuspeito: string[],
  formas: readonly string[],
) {
  for (const r of rastro) {
    expect(r.metodo, `${r.metodo} ${r.url}`).not.toMatch(/^(POST|PUT|PATCH)$/);
    expect(r.postData, `corpo em ${r.metodo} ${r.url}`).toBeNull();
    for (const forma of formas) {
      expect(`${r.url} ${r.postData ?? ''}`, `sentinela em ${r.metodo} ${r.url}`).not.toContain(
        forma,
      );
    }
  }
  expect([...hosts], 'hosts de terceiros').toEqual([]);
  for (const linha of consoleSuspeito) {
    for (const forma of formas) {
      expect(linha, `sentinela no console: ${linha}`).not.toContain(forma);
    }
  }
}

async function auditarUrlEHash(page: Page, rotulo: string, formas: readonly string[]) {
  const url = page.url();
  for (const forma of formas) {
    expect(url, `${rotulo}: sentinela na URL: ${url}`).not.toContain(forma);
  }
  const hash = await page.evaluate(() => window.location.hash);
  for (const forma of formas) {
    expect(hash, `${rotulo}: sentinela no hash: ${hash}`).not.toContain(forma);
  }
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
  expect(estado.local, `${rotulo}: localStorage`).toEqual({});
  expect(estado.session, `${rotulo}: sessionStorage`).toEqual({});
  expect(estado.cookies, `${rotulo}: cookies`).toBe('');
  expect(estado.idb, `${rotulo}: IndexedDB`).toEqual([]);
  expect(estado.caches, `${rotulo}: CacheStorage`).toEqual([]);
}

async function marcarSentinela(page: Page, cfg: RotaConfig) {
  for (const d of cfg.sentinela) {
    await page.getByRole('checkbox', { name: `Dezena ${d}`, exact: true }).click();
  }
  // 0 acertos contra o concurso real: resultado determinístico.
  await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();
}

/** CTA nativo da home para a rota (gerado por listEnabled(), D21). */
async function entrarPelaHome(page: Page, cfg: RotaConfig) {
  const cta = page.locator(`main a[href="${cfg.rota}"]`).first();
  await Promise.all([page.waitForURL(cfg.rota), cta.click()]);
  await expect(page).toHaveURL(`http://${HOST_LOCAL}:3000${cfg.rota}`);
}

async function marcarDocumentoSuporte(page: Page) {
  await page.evaluate(() => {
    (window as unknown as Record<string, string>).__medio2 = 'marcado';
  });
}

async function documentoEhNovo(page: Page, rotulo: string) {
  const marcador = await page.evaluate(
    () => (window as unknown as Record<string, unknown>).__medio2,
  );
  expect(marcador, `${rotulo}: documento NÃO é novo (SPA/bfcache?)`).toBeUndefined();
}

test.describe('MEDIO-2: sentinela de aposta nas rotas de conferência', () => {
  for (const cfg of ROTAS) {
    const formas = formasSentinela(cfg.sentinela);

    test(`nenhum vazamento com aposta sentinela em ${cfg.rota}`, async ({ page }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      await page.goto('/');
      await marcarDocumentoSuporte(page);
      await entrarPelaHome(page, cfg);
      await documentoEhNovo(page, `${cfg.rota} chegada`);
      await auditarArmazenamento(page, `${cfg.rota} pré-aposta`);

      await marcarSentinela(page, cfg);

      await auditarUrlEHash(page, `${cfg.rota} pós-aposta`, formas);
      await auditarArmazenamento(page, `${cfg.rota} pós-aposta`);

      const conferir = page.getByRole('button', { name: 'Conferir com o resultado' });
      await expect(conferir).toBeEnabled();
      await conferir.click();
      await auditarUrlEHash(page, `${cfg.rota} pós-conferir`, formas);

      auditarRastro(rastro, hosts, consoleSuspeito, formas);
    });

    test(`navegação de documento e aposta zerada em ${cfg.rota}`, async ({ page }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      await page.goto('/');
      await marcarDocumentoSuporte(page);
      await entrarPelaHome(page, cfg);
      await documentoEhNovo(page, `${cfg.rota} chegada`);
      await marcarSentinela(page, cfg);
      await marcarDocumentoSuporte(page);
      await auditarUrlEHash(page, `${cfg.rota} pós-aposta`, formas);

      // De volta ao informativo (documento completo, B1/D21).
      // MV2-01: no mobile o link do header fica dentro do <details> "Loterias";
      // :visible desambigua o <a> do menu (mobile) do da barra (desktop).
      const summaryMenu = page.locator('nav[aria-label="Navegação principal"] details > summary');
      if ((await summaryMenu.count()) > 0 && (await summaryMenu.isVisible())) {
        await summaryMenu.click();
      }
      const linkVolta = page.locator(
        `nav[aria-label="Navegação principal"] a:visible[href="${cfg.hub}"]`,
      );
      await Promise.all([page.waitForURL(cfg.hub), linkVolta.click()]);
      await documentoEhNovo(page, `${cfg.rota} volta ao informativo`);
      await marcarDocumentoSuporte(page);

      await Promise.all([page.waitForURL(cfg.rota), page.goBack()]);
      await documentoEhNovo(page, `${cfg.rota} pós-voltar`);
      await auditarUrlEHash(page, `${cfg.rota} pós-voltar`, formas);
      const contadorAposVoltar = await page
        .locator('aside[aria-label="Seu jogo"] b')
        .first()
        .textContent();
      expect(contadorAposVoltar, 'aposta restaurada após voltar').toBe('0');

      await auditarArmazenamento(page, `${cfg.rota} pós-voltar`);
      auditarRastro(rastro, hosts, consoleSuspeito, formas);
    });

    test(`erro com aposta inválida em ${cfg.rota}`, async ({ page }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      await page.goto('/');
      await marcarDocumentoSuporte(page);
      await entrarPelaHome(page, cfg);
      await documentoEhNovo(page, `${cfg.rota} chegada`);

      // Aposta INVÁLIDA: uma dezena abaixo do mínimo da modalidade.
      for (const d of cfg.sentinela.slice(0, cfg.min - 1)) {
        await page.getByRole('checkbox', { name: `Dezena ${d}`, exact: true }).click();
      }
      await expect(page.getByText(cfg.mensagemErro).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Conferir com o resultado' })).toBeDisabled();

      await auditarUrlEHash(page, `${cfg.rota} erro`, formas);
      await auditarArmazenamento(page, `${cfg.rota} erro`);
      auditarRastro(rastro, hosts, consoleSuspeito, formas);
    });

    test(`surpresinha em ${cfg.rota}`, async ({ page }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      await page.goto('/');
      await marcarDocumentoSuporte(page);
      await entrarPelaHome(page, cfg);
      await documentoEhNovo(page, `${cfg.rota} chegada`);

      await page.getByRole('button', { name: 'Surpresinha' }).click();
      const contador = await page.locator('aside[aria-label="Seu jogo"] b').first().textContent();
      expect(contador, `surpresinha deve marcar o mínimo (${cfg.min})`).toBe(String(cfg.min));
      await expect(page.locator('#resultado-conferencia')).toBeVisible();

      await auditarUrlEHash(page, `${cfg.rota} surpresinha`, formas);
      await auditarArmazenamento(page, `${cfg.rota} surpresinha`);
      auditarRastro(rastro, hosts, consoleSuspeito, formas);
    });

    test(`entrada rápida em ${cfg.rota} (MV2-05c): aposta colada 100% em memória`, async ({
      page,
    }) => {
      const rastro: Rastro[] = [];
      const hosts = new Set<string>();
      const consoleSuspeito: string[] = [];
      monitorar(page, rastro, hosts, consoleSuspeito);

      await page.goto('/');
      await marcarDocumentoSuporte(page);
      await entrarPelaHome(page, cfg);
      await documentoEhNovo(page, `${cfg.rota} chegada`);

      // Abre o <details> da Entrada Rápida e DIGITA a aposta sentinela real.
      await page.getByText('Digitar ou colar dezenas').click();
      const campo = page.getByLabel('Digitar ou colar dezenas');
      await campo.fill(cfg.sentinela.map((n) => String(n).padStart(2, '0')).join(' '));
      await page.getByRole('button', { name: 'Aplicar' }).click();
      // A entrada virou seleção do volante (contador do painel) e a conferência
      // reativa mostra o mesmo veredito determinístico da aposta sentinela.
      await expect(page.locator('aside[aria-label="Seu jogo"] b').first()).toHaveText(
        String(cfg.sentinela.length),
      );
      await expect(page.getByText(/Não foi premiado neste concurso/)).toBeVisible();

      // NADA sai do navegador: URL/hash, storage, rede e console íntegros.
      await auditarUrlEHash(page, `${cfg.rota} entrada-rapida`, formas);
      await auditarArmazenamento(page, `${cfg.rota} entrada-rapida`);
      auditarRastro(rastro, hosts, consoleSuspeito, formas);
    });
  }
});
