import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

/**
 * Fase 05 E2 (docs/21 §10): homologação por RUNTIME (`SITE_ENV=staging`).
 *
 * O MESMO build atende os dois modos (decisão no proxy/headers, nunca no
 * build — páginas estáticas/ISR são geradas nele):
 *
 * 1. PRODUÇÃO (servidor principal, sem `SITE_ENV`): NADA muda — robots.txt
 *    indexável com `Sitemap`, `/sitemap.xml` com URLs, SEM X-Robots-Tag.
 * 2. HOMOLOGAÇÃO (servidor auxiliar com `SITE_ENV=staging`): X-Robots-Tag
 *    `noindex, nofollow, noarchive` em todas as respostas, robots.txt com
 *    `Disallow: /` e sem `Sitemap`, `/sitemap.xml` → 404; `canonical`
 *    continua apontando ao `SITE_URL`.
 *
 * Servidor auxiliar: porta por worker (3304 + TEST_WORKER_INDEX), protocolo
 * de encerramento igual ao dos demais specs (nunca servidor vivo).
 */

const MODO_STAGING = process.env.SITE_ENV_E2E === 'staging';

test.describe.configure({ mode: 'serial' });

test.describe('produção (sem SITE_ENV): indexação intacta (E2)', () => {
  test.skip(MODO_STAGING, 'momento homologação: o servidor principal não roda aqui');

  test('robots.txt indexável com Sitemap; sem X-Robots-Tag; sitemap com URLs', async ({
    request,
  }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    const corpo = await robots.text();
    expect(corpo).toContain('Sitemap');
    expect(corpo).toContain('Allow');
    expect(robots.headers()['x-robots-tag']).toBeUndefined();

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain('<urlset');

    for (const rota of ['/', '/mega-sena', '/api/health']) {
      const res = await request.get(rota);
      expect(res.headers()['x-robots-tag']).toBeUndefined();
    }
  });
});

test.describe('homologação (SITE_ENV=staging): noindex em runtime (E2)', () => {
  test.skip(!MODO_STAGING, 'momento homologação: só com SITE_ENV_E2E=staging');

  const WORKER = process.env.TEST_WORKER_INDEX ?? '0';
  const PORTA = 3304 + Number(WORKER);
  const ORIGEM = `http://127.0.0.1:${PORTA}`;

  let servidor: ChildProcess | null = null;
  let copia: string | null = null;

  test.beforeAll(async () => {
    // COPIA do standalone: o cache ISR é por diretório e o servidor principal
    // (SITE_URL=:3000) escreve HTML com o canonical do build nele — sem cópia
    // própria, o staging servia HTML de outra env (mesmo isolamento do
    // momento B dos anúncios).
    copia = mkdtempSync(join(tmpdir(), 'standalone-homolog-'));
    cpSync(join('.next', 'standalone'), copia, { recursive: true });
    // O cache ISR copiado contém entradas geradas no BUILD (SITE_URL do build
    // — canonical :3000) em DOIS lugares: `.next/cache` e o route-cache do
    // Turbopack em `.next/server/route-cache`; sem limpá-los, o staging serve
    // HTML de outra env até a revalidação. A cópia não tem dono ainda: é
    // seguro apagar. O hub é dinâmico e regenera com a env do runtime.
    rmSync(join(copia, '.next', 'cache'), { recursive: true, force: true });
    rmSync(join(copia, '.next', 'server', 'route-cache'), { recursive: true, force: true });
    servidor = spawn(process.execPath, [join(copia, 'server.js')], {
      cwd: copia,
      env: {
        ...process.env,
        PORT: String(PORTA),
        HOSTNAME: '127.0.0.1',
        DATA_DIR: `${process.cwd()}/.data-e2e`,
        SITE_URL: ORIGEM,
        SITE_ENV: 'staging',
      },
      stdio: 'ignore',
    });
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`${ORIGEM}/api/health`);
        if (res.ok) return;
      } catch {
        // ainda subindo
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('servidor de homologação não subiu em 30 s');
  });

  test.afterAll(async () => {
    if (servidor && servidor.exitCode === null) servidor.kill('SIGTERM');
    for (let i = 0; i < 50; i++) {
      if (!servidor || servidor.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    if (servidor && servidor.exitCode === null) servidor.kill('SIGKILL');
    servidor = null;
    if (copia) {
      for (let i = 0; i < 10; i++) {
        try {
          rmSync(copia, { recursive: true, force: true });
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 200)); // Windows: arquivo ainda preso
        }
      }
      copia = null;
    }
  });

  test('X-Robots-Tag noindex, nofollow, noarchive em TODAS as respostas', async () => {
    const respostas = await Promise.all(
      ['/', '/mega-sena', '/mega-sena/concurso/3084', '/mega-sena/conferir', '/api/health'].map(
        async (rota) => {
          const res = await fetch(`${ORIGEM}${rota}`);
          const headers = Object.fromEntries(res.headers);
          return {
            rota,
            status: res.status,
            xRobots: headers['x-robots-tag'],
            contentType: headers['content-type'] ?? '',
          };
        },
      ),
    );
    for (const r of respostas) {
      expect(r.status, r.rota).toBe(200);
      expect(r.xRobots, r.rota).toBe('noindex, nofollow, noarchive');
    }
  });

  test('robots.txt: Disallow / e SEM Sitemap; /sitemap.xml → 404', async () => {
    const robots = await fetch(`${ORIGEM}/robots.txt`);
    expect(robots.status).toBe(200);
    const corpo = await robots.text();
    expect(corpo).toContain('User-agent: *');
    expect(corpo).toContain('Disallow: /');
    expect(corpo).not.toContain('Sitemap');
    expect(corpo).not.toContain('Allow:');
    expect(robots.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');

    const sitemap = await fetch(`${ORIGEM}/sitemap.xml`);
    expect(sitemap.status).toBe(404);
    expect(sitemap.headers.get('x-robots-tag')).toBe('noindex, nofollow, noarchive');
  });

  test('canonical continua apontando ao SITE_URL (nunca muda em staging)', async () => {
    // A origem canônica é a própria origem do servidor de homologação
    // (SITE_URL dela); NUNCA um host de request ou domínio de produção.
    const res = await fetch(`${ORIGEM}/mega-sena`);
    const html = await res.text();
    const canonical = /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/.exec(html)?.[1];
    expect(canonical, 'canonical do hub em homologação').toBe(`${ORIGEM}/mega-sena`);
  });
});
