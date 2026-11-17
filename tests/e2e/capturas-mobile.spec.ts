import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import {
  copiarFonteDados,
  desligarServidorAuxiliar,
  lerDezenarios,
  marcar,
  medirAlvos,
  medirAlturaPrimeiroConteudo,
  medirFixos,
  medirHeader,
  medirTextos,
  subirServidorAuxiliar,
  urlAux,
  type DezenarioMod,
  type MedidasTela,
} from '../support/capturas-mobile';

/**
 * EVIDÊNCIA MOBILE para o adm-design (usuário achou o celular "pouco
 * prático"; docs/19 §1.2). SOMENTE capturas/medidas — nenhum código de
 * produção é alterado aqui.
 *
 * - Dados REAIS recentes: copia o snapshot do manager (Mega 3086, Lotofácil
 *   3831, Quina 7169, Lotomania 3000, com status.json real do daemon) para
 *   FORA do repositório e serve por um servidor standalone AUXILIAR (:3102)
 *   — o build roda com DATA_DIR correspondente (gate com .gate.lock).
 * - Viewports 360×640 e 390×844, claro e escuro, projeto mobile (touch).
 * - Teclado virtual do SO não é emulável pelo Playwright: registrado como
 *   limitação no relatório.
 * - Este spec é PESADO (≈4 min): roda só com CAPTURAS_MOBILE=1 para não
 *   pesar os gates comuns (`npx playwright test` normal o pula).
 */

test.skip(process.env.CAPTURAS_MOBILE !== '1', 'Evidência mobile: rode com CAPTURAS_MOBILE=1');

// Evidências FORA de test-results/ (que o Playwright LIMPA a cada run —
// o gerente perdeu 250 PNGs assim): gravam em evidencias/capturas-mobile/.
const SAIDA = join('evidencias', 'capturas-mobile');
// MV2 (docs/19 §6.5): 360×640, 390×844 e PAISAGEM 640×360, claro e escuro.
const COMBOS = [
  { largura: 360, altura: 640, esquema: 'claro' },
  { largura: 360, altura: 640, esquema: 'escuro' },
  { largura: 390, altura: 844, esquema: 'claro' },
  { largura: 390, altura: 844, esquema: 'escuro' },
  { largura: 640, altura: 360, esquema: 'claro' },
  { largura: 640, altura: 360, esquema: 'escuro' },
] as const;

let fonteDir: string | null = null;
let fonteOrigem: string = 'e2e';
let dezenarios: Record<string, DezenarioMod> = {};

test.beforeAll(async () => {
  mkdirSync(SAIDA, { recursive: true });
  const fonte = copiarFonteDados();
  fonteDir = fonte.dir;
  fonteOrigem = fonte.origem;
  dezenarios = lerDezenarios(fonte.dir);
  await subirServidorAuxiliar(fonte.dir);
});

test.afterAll(async () => {
  await desligarServidorAuxiliar();
});

async function abrir(page: Page, caminho: string): Promise<void> {
  await page.goto(urlAux(caminho));
}

async function capturar(page: Page, nome: string, fundo = false): Promise<void> {
  await page.screenshot({
    path: join(SAIDA, nome),
    fullPage: fundo,
    animations: 'disabled',
  });
}

/** Entrada e configuração de cada combo (viewport × claro/escuro). */
async function preparar(
  page: Page,
  largura: number,
  altura: number,
  esquema: string,
): Promise<string> {
  await page.setViewportSize({ width: largura, height: altura });
  await page.emulateMedia({ colorScheme: esquema === 'escuro' ? 'dark' : 'light' });
  return `${largura}-${esquema}`;
}

test.describe('telas informativas mobile (home, hubs, concurso, histórico, escolha)', () => {
  for (const { largura, altura, esquema } of COMBOS) {
    test(`telas completas — ${largura}×${altura} ${esquema}`, async ({ page }) => {
      test.setTimeout(240_000);
      const sufixo = await preparar(page, largura, altura, esquema);

      await abrir(page, '/');
      await expect(
        page.getByRole('heading', { name: 'Portal de Loterias', level: 1 }),
      ).toBeVisible();
      await capturar(page, `mob-home-${sufixo}.png`, true);
      await capturar(page, `mob-home-dobra-${sufixo}.png`);

      for (const slug of ['mega-sena', 'quina', 'lotofacil', 'lotomania']) {
        await abrir(page, `/${slug}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await capturar(page, `mob-hub-${slug}-${sufixo}.png`, true);
        // Cabeçalho/nav SEM menu de gaveta (evidência: lista sempre aberta).
        await capturar(page, `mob-menu-fechado-${slug}-${sufixo}.png`);
        // MV2-01 (correção adm-design M1): menu ABERTO com o painel ocupando
        // a LARGURA INTEIRA da barra + alvos dos itens (min-h-11).
        const summaryMenu = page.locator('nav[aria-label="Navegação principal"] details > summary');
        if (await summaryMenu.isVisible()) {
          await summaryMenu.click();
          const painel = await page.evaluate(() => {
            const div = document.querySelector(
              'nav[aria-label="Navegação principal"] details > div',
            );
            if (!div) return null;
            const r = div.getBoundingClientRect();
            return { largura: Math.round(r.width), tela: document.documentElement.clientWidth };
          });
          const itens = await page.evaluate(() =>
            [
              ...document.querySelectorAll('nav[aria-label="Navegação principal"] details li a'),
            ].map((a) => {
              const r = a.getBoundingClientRect();
              return {
                rotulo: (a.textContent ?? '').trim(),
                largura: Math.round(r.width),
                altura: Math.round(r.height),
              };
            }),
          );
          // Correção M1 [ALTA]: o painel deve cobrir a largura ÚTIL inteira.
          expect(
            painel?.largura ?? 0,
            'painel do menu aberto deve ter largura total da tela',
          ).toBeGreaterThanOrEqual((painel?.tela ?? 360) - 4);
          expect(
            itens.every((i) => i.altura >= 44),
            'itens do menu >= 44px de altura',
          ).toBe(true);
          writeFileSync(
            join(SAIDA, `mob-menu-aberto-medidas-${sufixo}.json`),
            JSON.stringify({ painel, itens }, null, 2),
          );
          await capturar(page, `mob-menu-aberto-${slug}-${sufixo}.png`);
          await summaryMenu.click(); // fecha: não vaza nas capturas seguintes
        }
      }

      const mega = dezenarios.megasena!;
      const loto = dezenarios.lotomania!;
      await abrir(page, `/mega-sena/concurso/${mega.contest}`);
      await expect(page.getByRole('heading', { name: /concurso/ })).toBeVisible();
      await capturar(page, `mob-concurso-mega-sena-${sufixo}.png`, true);
      await abrir(page, `/lotomania/concurso/${loto.contest}`);
      await capturar(page, `mob-concurso-lotomania-${sufixo}.png`, true);

      await abrir(page, '/mega-sena/historico');
      await capturar(page, `mob-historico-mega-sena-${sufixo}.png`, true);
      await abrir(page, '/lotomania/historico');
      await capturar(page, `mob-historico-lotomania-${sufixo}.png`, true);

      await abrir(page, '/conferir');
      await expect(
        page.getByRole('navigation', { name: 'Modalidades do conferidor' }),
      ).toBeVisible();
      await capturar(page, `mob-conferir-escolha-${sufixo}.png`, true);

      // Rolagem longa: fullPage já capturado; +1 viewport da área do polegar.
      await abrir(page, '/lotomania/conferir');
      await page.keyboard.press('End');
      await page.waitForTimeout(300);
      await capturar(page, `mob-polegar-fim-conferir-lotomania-${sufixo}.png`);
      await abrir(page, '/');
      await page.keyboard.press('End');
      await page.waitForTimeout(300);
      await capturar(page, `mob-polegar-fim-home-${sufixo}.png`);
    });
  }
});

test.describe('volante de cada modalidade nos 5 estados (mobile)', () => {
  const MODS = ['megasena', 'quina', 'lotofacil', 'lotomania'] as const;

  for (const { largura, altura, esquema } of COMBOS) {
    test(`volantes 4 modalidades × 5 estados — ${largura}×${altura} ${esquema}`, async ({
      page,
    }) => {
      test.setTimeout(300_000);
      const sufixo = await preparar(page, largura, altura, esquema);

      for (const mod of MODS) {
        const d = dezenarios[mod]!;
        await abrir(page, `/${d.slug}/conferir`);

        // 1. VAZIO
        await expect(page.getByText(/Marque mais \d+ dezena/)).toBeVisible();
        await capturar(page, `mob-volante-${d.slug}-vazio-${sufixo}.png`, true);

        // 2. PARCIAL (abaixo do mínimo)
        await marcar(page, d.parcial);
        await capturar(page, `mob-volante-${d.slug}-parcial-${sufixo}.png`, true);

        // 3. VÁLIDO (valor da aposta visível; conferência reativa sem prêmio)
        // MV2-03: Limpar no grupo "Ações do volante" (o sticky bar tem o seu).
        await page
          .getByRole('group', { name: 'Ações do volante' })
          .getByRole('button', { name: 'Limpar' })
          .click();
        await marcar(page, d.semPremio);
        await expect(page.getByText('Jogo válido. Pronto para conferir.')).toBeVisible();
        await capturar(page, `mob-volante-${d.slug}-valido-${sufixo}.png`, true);

        // 4. CONFERIDO — NÃO premiado (após o botão Conferir)
        await page.getByRole('button', { name: 'Conferir com o resultado' }).click();
        await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
        await capturar(page, `mob-volante-${d.slug}-conferido-nao-premiado-${sufixo}.png`, true);

        // 5. CONFERIDO — PREMIADO (aposta com as sorteadas REAIS)
        await page
          .getByRole('group', { name: 'Ações do volante' })
          .getByRole('button', { name: 'Limpar' })
          .click();
        await marcar(page, d.premiada);
        await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
        await capturar(page, `mob-volante-${d.slug}-conferido-premiado-${sufixo}.png`, true);
      }
    });
  }
});

/**
 * Capturas do ACORDEÃO "Entrada Rápida" ABERTO (parecer adm-design M2,
 * BAIXA 1) + verificação MV2-08: o input tem fonte >= 16px (anti-zoom iOS).
 */
test.describe('capturas da Entrada Rápida aberta (MV2-05c/08)', () => {
  test.beforeAll(() => {
    mkdirSync(SAIDA, { recursive: true });
  });

  for (const { largura, altura, esquema } of [
    { largura: 360, altura: 640, esquema: 'claro' },
    { largura: 360, altura: 640, esquema: 'escuro' },
    { largura: 390, altura: 844, esquema: 'claro' },
    { largura: 390, altura: 844, esquema: 'escuro' },
  ] as const) {
    test(`entrada rápida aberta — ${largura}×${altura} ${esquema}`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await page.emulateMedia({ colorScheme: esquema === 'escuro' ? 'dark' : 'light' });
      await abrir(page, '/lotomania/conferir');
      await page.getByText('Digitar ou colar dezenas').click();
      const campo = page.getByLabel('Digitar ou colar dezenas');
      await expect(campo).toBeVisible();
      // MV2-08: 16px garante que o iOS Safari não força auto-zoom.
      const fs = await campo.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(fs, 'font-size do input >= 16px (anti-zoom)').toBeGreaterThanOrEqual(16);
      await campo.fill('04 12 23');
      await page.screenshot({
        path: join(
          SAIDA,
          `mob-entrada-rapida-${largura}-${esquema === 'escuro' ? 'escuro' : 'claro'}.png`,
        ),
        fullPage: true,
        animations: 'disabled',
      });
    });
  }
});

test.describe('medidas objetivas (360, 390 e 640 paisagem; claro)', () => {
  const ALTURA_POR_LARGURA: Record<number, number> = { 360: 640, 390: 844, 640: 360 };
  const TELAS: { tela: string; caminho: string; primeiroUtil: string }[] = [
    { tela: 'home', caminho: '/', primeiroUtil: 'main section h2' },
    {
      tela: 'hub-mega-sena',
      caminho: '/mega-sena',
      primeiroUtil: 'ul[aria-label="Dezenas sorteadas"] li',
    },
    {
      tela: 'hub-lotomania',
      caminho: '/lotomania',
      primeiroUtil: 'ul[aria-label="Dezenas sorteadas"] li',
    },
    {
      tela: 'conferir-escolha',
      caminho: '/conferir',
      primeiroUtil: 'nav[aria-label="Modalidades do conferidor"] a',
    },
    {
      tela: 'volante-mega-sena',
      caminho: '/mega-sena/conferir',
      primeiroUtil: '[role="checkbox"]',
    },
    {
      tela: 'volante-lotomania',
      caminho: '/lotomania/conferir',
      primeiroUtil: '[role="checkbox"]',
    },
  ];

  for (const largura of [360, 390, 640] as const) {
    test(`medidas — ${largura}px`, async ({ page }) => {
      test.setTimeout(240_000);
      const altura = ALTURA_POR_LARGURA[largura]!;
      await page.setViewportSize({ width: largura, height: altura });
      await page.emulateMedia({ colorScheme: 'light' });

      const medidas: MedidasTela[] = [];
      for (const { tela, caminho, primeiroUtil } of TELAS) {
        await abrir(page, caminho);
        await page.waitForTimeout(300);
        const alvos = await medirAlvos(page);
        medidas.push({
          tela: `${tela}@${largura}`,
          largura,
          alturaHeader: await medirHeader(page),
          alturaPrimeiroConteudo: await medirAlturaPrimeiroConteudo(page, primeiroUtil),
          alvosMenores44: alvos.m44,
          alvosMenores24: alvos.m24,
          textosMenores14px: await medirTextos(page),
          fixosSticky: await medirFixos(page),
        });
      }

      // Fluxo home → resultado da conferência (aposta REAL premiada da Mega).
      const mega = dezenarios.megasena!;
      let toques = 0;
      // O teste NÃO rola manualmente: o app faz scrollIntoView ao apertar
      // "Conferir"; o usuário não precisa rolar para ABRIR o resultado.
      const rolagensManuais = 0;
      await abrir(page, '/');
      toques += 1;
      await page.locator('main a[href="/mega-sena/conferir"]').first().click();
      for (const dezena of mega.premiada) {
        toques += 1;
        await page.getByRole('checkbox', { name: `Dezena ${dezena}`, exact: true }).click();
      }
      toques += 1;
      await page.getByRole('button', { name: 'Conferir com o resultado' }).click();
      await expect(page.getByRole('heading', { name: 'Resultado da conferência' })).toBeVisible();
      const caixa = await page.locator('#resultado-conferencia').boundingBox();
      const vp = page.viewportSize();
      const resultadoNoPolegar = caixa !== null && caixa.y >= 0 && caixa.y < (vp?.height ?? 0);

      const relatorio = {
        fonteDados: { dir: fonteDir, origem: fonteOrigem },
        concursoReal: { megaSena: mega.contest, lotomania: dezenarios.lotomania!.contest },
        fluxoConferencia: {
          toques,
          // O teste NÃO rola manualmente: o app faz scrollIntoView ao apertar
          // "Conferir"; rolagens necessárias para o usuário = 0 explícitas,
          // mas o resultado aparece FORA da 1ª dobra (ver altura abaixo).
          rolagensManuaisDoTeste: rolagensManuais,
          resultadoVisivelSemRolagem: resultadoNoPolegar,
          yResultado: caixa ? Math.round(caixa.y) : null,
        },
        telas: medidas,
        limitacoes: [
          'Teclado virtual do SO não é emulável pelo Playwright (registrado como limitação).',
          'MV2-01: no mobile o menu é <details> "Loterias" nativo (ver mob-menu-fechado-*); sem JS.',
        ],
      };
      writeFileSync(join(SAIDA, `medidas-${largura}.json`), JSON.stringify(relatorio, null, 2));

      const linhas: string[] = [
        `# Medidas mobile (${largura}px) — fonte: ${fonteOrigem} (${fonteDir})`,
        '',
        `Fluxo home → conferência: ${relatorio.fluxoConferencia.toques} toques, ${relatorio.fluxoConferencia.rolagensManuaisDoTeste} rolagens manuais; resultado ${relatorio.fluxoConferencia.resultadoVisivelSemRolagem ? 'VISÍVEL' : 'FORA DA 1ª DOBRA'} ao abrir a conferência (y=${relatorio.fluxoConferencia.yResultado}px).`,
        '',
      ];
      for (const m of medidas) {
        linhas.push(`## ${m.tela}`);
        linhas.push(`- Altura do header: ${m.alturaHeader ?? '?'}px (MV2-01: <= 60px no mobile).`);
        linhas.push(`- 1º conteúdo útil a ${m.alturaPrimeiroConteudo ?? '?'}px de página.`);
        linhas.push(
          `- Alvos < 44px: ${m.alvosMenores44.length} (ex.: ${m.alvosMenores44
            .slice(0, 5)
            .map((a) => `${a.tag} "${a.rotulo}" ${a.w}×${a.h}`)
            .join('; ')})`,
        );
        linhas.push(
          `- Alvos < 24px: ${m.alvosMenores24.length}${
            m.alvosMenores24.length > 0
              ? ` — ${m.alvosMenores24
                  .slice(0, 5)
                  .map((a) => `${a.tag} "${a.rotulo}" ${a.w}×${a.h}`)
                  .join('; ')}`
              : ''
          }`,
        );
        linhas.push(
          `- Textos < 14px: ${m.textosMenores14px.total} nós (amostras: ${m.textosMenores14px.amostras
            .slice(0, 4)
            .join(' | ')})`,
        );
        linhas.push(
          `- Fixos/sticky: ${m.fixosSticky.length}${
            m.fixosSticky.length > 0
              ? ` — ${m.fixosSticky.map((f) => `${f.pos} ${f.tag} ${f.altura}px`).join('; ')}`
              : ''
          }`,
        );
        linhas.push('');
      }
      writeFileSync(join(SAIDA, `medidas-${largura}.md`), linhas.join('\n'));
    });
  }
});
