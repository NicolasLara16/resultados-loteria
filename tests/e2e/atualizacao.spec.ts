import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, type Locator, test } from '@playwright/test';

import { formatDateTimeBRT } from '../../src/components/lottery/format';

/**
 * UpdateStatus (Etapa 0 da correção de atualização, docs/17 §3.2 + docs/19
 * §1.3 + docs/18 §7.4) contra snapshot/status REAIS em DATA_DIR=.data-e2e:
 * os carimbos vêm de `status.json` gerado pelo helper com a proveniência REAL
 * das fixtures (`meta.json → fetchedAt`, data da captura oficial). Nada
 * inventado.
 *
 * docs/18 §7.4 item 4: o carimbo é do SNAPSHOT/STATUS, nunca do relógio do
 * request — o HTML é servido do cache ISR/CDN e a data tem de descrever o
 * dado que a página contém. O teste prova o contrário do óbvio: o carimbo da
 * página é o dia da CAPTURA da fixture (12–13/11/2026) e NUNCA o dia de hoje.
 */

/** fetchedAt REAL da fixture (meta.json) → formato do componente. */
function carimboEsperado(lottery: string, contest: number): string {
  const meta = JSON.parse(
    readFileSync(join('tests', 'fixtures', lottery, `${contest}.caixa.meta.json`), 'utf8'),
  ) as { fetchedAt: string };
  return formatDateTimeBRT(meta.fetchedAt);
}

function indicador(page: import('@playwright/test').Page): Locator {
  // StaleBanner também é role="status": o UpdateStatus é o que tem "Atualizado em".
  return page.locator('p[role="status"]', { hasText: 'Atualizado em' }).first();
}

test.describe('UpdateStatus — selo + carimbo do status (não do request)', () => {
  test('hub da Mega-Sena: selo + carimbo da captura real da fixture 3084', async ({ page }) => {
    await page.goto('/mega-sena');
    const indicadorMega = indicador(page);
    // Fixture 3084 capturada em 12/11/2026 às 13:15 BRT (status ok/idle).
    await expect(indicadorMega).toContainText(`Atualizado em ${carimboEsperado('megasena', 3084)}`);
    // Snapshot de E2E está datado (fixture antiga): selo "Aguardando o
    // resultado do concurso N" — o StaleBanner NÃO repete a frase (docs/19 §1.3).
    await expect(page.getByText(/Aguardando o resultado do concurso \d+/)).toBeVisible();
    await expect(page.getByText('Aguardando o resultado do concurso 3085')).toBeVisible();
  });

  test('carimbo vem do status.json, NUNCA do relógio do request (docs/18 §7.4)', async ({
    page,
  }) => {
    await page.goto('/lotomania');
    const indicadorLoto = indicador(page);
    await expect(indicadorLoto).toContainText(
      `Atualizado em ${carimboEsperado('lotomania', 2997)}`,
    );
    // Se o carimbo fosse do request, mostraria o dia de hoje — que é OUTRO.
    const hojeBRT = formatDateTimeBRT(new Date().toISOString()).split(' ')[0];
    await expect(indicadorLoto).not.toContainText(`Atualizado em ${hojeBRT}`);
  });

  test('o mesmo HTML 2× com intervalo exibe o MESMO carimbo (cache coerente)', async ({ page }) => {
    await page.goto('/quina');
    const primeiro = (await indicador(page).textContent()) ?? '';
    await expect(indicador(page)).toContainText(`Atualizado em ${carimboEsperado('quina', 7164)}`);
    await page.waitForTimeout(2_000);
    await page.goto('/quina');
    const segundo = (await indicador(page).textContent()) ?? '';
    expect(segundo, 'carimbo deve ser idêntico entre requisições').toBe(primeiro);
  });

  test('concurso e histórico exibem o carimbo do status', async ({ page }) => {
    await page.goto('/mega-sena/concurso/3084');
    await expect(indicador(page)).toContainText(
      `Atualizado em ${carimboEsperado('megasena', 3084)}`,
    );
    await expect(page.getByText('Em dia')).toBeVisible();

    await page.goto('/lotofacil/historico');
    await expect(indicador(page)).toContainText(
      `Atualizado em ${carimboEsperado('lotofacil', 3826)}`,
    );
  });

  test('hub da Quina: selo "Fonte indisponível" e StaleBanner em modo CONTEXTO', async ({
    page,
  }) => {
    // Fixture de status da Quina: health failing (classe network), carimbo =
    // último SUCESSO real (meta fetchedAt). Matriz docs/19 §1.3 linha 3:
    // o StaleBanner NÃO repete a frase — só o contexto complementar.
    await page.goto('/quina');
    await expect(
      page.getByText('Fonte indisponível — exibindo o último resultado válido'),
    ).toHaveCount(1);
    await expect(page.getByText('Atualização pendente')).toHaveCount(0);
    await expect(page.getByText(/Último concurso salvo: 7164/)).toBeVisible();
    await expect(indicador(page)).toContainText(`Atualizado em ${carimboEsperado('quina', 7164)}`);
  });

  test('home: versão compacta por card, com o "(horário de Brasília)" só no subtítulo', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Carimbos e datas no horário de Brasília.')).toBeVisible();
    // Card da Mega: data curta da captura real, SEM o sufixo repetido.
    const cardMega = page.locator('main section', { hasText: 'Mega-Sena' }).first();
    await expect(cardMega).toContainText('Atualizado em 12/11 às 13:15');
    await expect(cardMega).not.toContainText('(horário de Brasília)');
    // Isolamento (docs/17 §3.2): a Quina com fonte falhando NÃO contamina as
    // demais — 3 cards em "Aguardando" e o da Quina em "Fonte indisponível".
    await expect(page.getByText(/Aguardando o resultado do concurso \d+/)).toHaveCount(3);
    const cardQuina = page.locator('main section', { hasText: 'Quina' }).first();
    await expect(
      cardQuina.getByText('Fonte indisponível — exibindo o último resultado válido'),
    ).toBeVisible();
    await expect(cardQuina).toContainText('Atualizado em 13/11 às 12:58');
  });

  test('conferidor: carimbo acima do volante, 100% SSR (sem script, D21)', async ({ page }) => {
    await page.goto('/lotomania/conferir');
    const posCarimbo = (await indicador(page).boundingBox())?.y ?? -1;
    const posVolante =
      (await page.getByRole('group', { name: /Volante de dezenas/ }).boundingBox())?.y ?? -1;
    expect(posCarimbo, 'carimbo acima do volante').toBeGreaterThan(0);
    expect(posVolante).toBeGreaterThan(posCarimbo);
    await expect(indicador(page)).toContainText(
      `Atualizado em ${carimboEsperado('lotomania', 2997)}`,
    );
  });
});
