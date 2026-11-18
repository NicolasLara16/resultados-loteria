/**
 * Helper de CAPTURA (evidência para o adm-design, docs/19 §1.2 — nada de
 * produção): roda um servidor standalone AUXILIAR com um DATA_DIR REAL
 * (snapshot copiado do scratchpad do manager: Mega 3086, Lotofácil 3831,
 * Quina 7169, Lotomania 3000 — só leitura) e mede usabilidade mobile.
 *
 * Regras: a fonte de dados é copiada para FORA do repositório; o servidor
 * auxiliar é SEMPRE encerrado no afterAll (nunca servidor vivo); nenhum
 * número é inventado — as apostas dos estados vêm dos dezenários REAIS de
 * `draws.json` da própria fonte.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

/**
 * Recursos POR WORKER (o Playwright roda 2 workers em paralelo): porta e
 * volume únicos por worker, para que dois servidores auxiliares nunca
 * colidam nem disputem o mesmo diretório.
 */
const WORKER = process.env.TEST_WORKER_INDEX ?? '0';

export const PORTA_AUX = 3102 + Number(WORKER);

/** Fontes candidatas do snapshot REAL do manager (só leitura). */
function fontesReais(): string[] {
  const base =
    'AppData/Local/Temp/claude/9e79df741ad111f1/032e6578-7a22-4a52-bc1a-6a87aebc8f06/scratchpad/real-data';
  const candidatos: string[] = [];
  if (process.env.USERPROFILE) {
    candidatos.push(join(process.env.USERPROFILE, base.replaceAll('/', '\\')));
  }
  candidatos.push(
    'C:/Users/USURIO~2/AppData/Local/Temp/claude/9e79df741ad111f1/032e6578-7a22-4a52-bc1a-6a87aebc8f06/scratchpad/real-data',
  );
  return candidatos;
}

export interface FonteDados {
  dir: string;
  origem: 'scratchpad-real' | 'e2e';
}

/** Copia o snapshot REAL para FORA do repo (fallback: .data-e2e do E2E). */
export function copiarFonteDados(): FonteDados {
  const dest = join(
    process.env.TEMP ?? process.env.TMP ?? '.',
    'opencode',
    `capturas-mobile-data-${WORKER}`,
  );
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const fonte of fontesReais()) {
    if (existsSync(fonte)) {
      cpSync(fonte, dest, { recursive: true });
      return { dir: dest, origem: 'scratchpad-real' };
    }
  }
  cpSync(join(process.cwd(), '.data-e2e'), dest, { recursive: true });
  return { dir: dest, origem: 'e2e' };
}

let servidor: ChildProcess | null = null;

/** Sobe o servidor auxiliar (:3102) e agrega /api/health. */
export async function subirServidorAuxiliar(dataDir: string): Promise<void> {
  servidor = spawn(process.execPath, ['.next/standalone/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORTA_AUX),
      HOSTNAME: '127.0.0.1',
      // D62: produção exige SITE_URL; loopback local.
      SITE_URL: process.env.SITE_URL ?? 'http://127.0.0.1:3000',
      DATA_DIR: dataDir,
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORTA_AUX}/api/health`);
      if (res.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('servidor auxiliar de capturas mobile não subiu em 30 s');
}

/** Protocolo: NUNCA servidor vivo — encerra e espera o processo sair. */
export async function desligarServidorAuxiliar(): Promise<void> {
  if (servidor && servidor.exitCode === null) servidor.kill('SIGTERM');
  for (let i = 0; i < 50; i++) {
    if (!servidor || servidor.exitCode !== null) break;
    await new Promise((res) => setTimeout(res, 100));
  }
  if (servidor && servidor.exitCode === null) servidor.kill('SIGKILL');
  servidor = null;
}

export function urlAux(caminho: string): string {
  return `http://127.0.0.1:${PORTA_AUX}${caminho}`;
}

export interface DezenarioMod {
  slug: string;
  nome: string;
  contest: number;
  sorteadas: number[];
  /** Aposta PREMIADA (contém todas as sorteadas; lotomania completa p/ 50). */
  premiada: number[];
  /** Aposta válida SEM prêmio (fora das faixas). */
  semPremio: number[];
  /** Aposta PARCIAL (abaixo do mínimo). */
  parcial: number[];
}

/** Dezenários REAIS do último concurso de cada modalidade da fonte. */
export function lerDezenarios(dataDir: string): Record<string, DezenarioMod> {
  const mods = ['megasena', 'quina', 'lotofacil', 'lotomania'];
  const dezenariosPorMod: Record<string, DezenarioMod> = {};
  for (const mod of mods) {
    const corpo = JSON.parse(readFileSync(join(dataDir, mod, 'draws.json'), 'utf8')) as {
      draws: {
        contest: number;
        numbers: number[];
      }[];
    };
    const ultimo = corpo.draws[corpo.draws.length - 1];
    if (!ultimo) throw new Error(`draws.json de ${mod} vazio`);
    const sorteadas = [...ultimo.numbers].sort((a, b) => a - b);
    const universo =
      mod === 'lotomania'
        ? Array.from({ length: 100 }, (_, i) => i)
        : Array.from(
            { length: mod === 'lotofacil' ? 25 : mod === 'quina' ? 80 : 60 },
            (_, i) => i + 1,
          );
    const deFora = universo.filter((n) => !sorteadas.includes(n));
    let premiada: number[];
    let semPremio: number[];
    let parcial: number[];
    if (mod === 'lotomania') {
      // Aposta fixa de 50: premiada = 20 sorteadas + 30 de fora (k=20);
      // sem prêmio = 14 sorteadas + 36 de fora (k=14, fora das faixas).
      premiada = [...sorteadas, ...deFora.slice(0, 30)];
      semPremio = [...sorteadas.slice(0, 14), ...deFora.slice(0, 36)];
      parcial = sorteadas.slice(0, 10);
    } else if (mod === 'lotofacil') {
      // Mínimo 15: premiada = as 15 sorteadas; sem prêmio = 10 fora + 5
      // sorteadas (k=5 < 11).
      premiada = [...sorteadas];
      semPremio = [...deFora.slice(0, 10), ...sorteadas.slice(0, 5)];
      parcial = sorteadas.slice(0, 10);
    } else if (mod === 'quina') {
      premiada = [...sorteadas];
      semPremio = [...deFora.slice(0, 5)];
      parcial = sorteadas.slice(0, 3);
    } else {
      premiada = [...sorteadas];
      semPremio = [...deFora.slice(0, 6)];
      parcial = sorteadas.slice(0, 3);
    }
    dezenariosPorMod[mod] = {
      slug: mod === 'megasena' ? 'mega-sena' : mod,
      nome:
        mod === 'megasena'
          ? 'Mega-Sena'
          : mod === 'lotofacil'
            ? 'Lotofácil'
            : mod === 'quina'
              ? 'Quina'
              : 'Lotomania',
      contest: ultimo.contest,
      sorteadas,
      premiada,
      semPremio,
      parcial,
    };
  }
  return dezenariosPorMod;
}

/** Marca dezenas no volante (rotulo "Dezena 00" no zero, docs/11 §8.2). */
export async function marcar(page: Page, dezenas: number[]): Promise<void> {
  for (const d of dezenas) {
    await page
      .getByRole('checkbox', { name: d === 0 ? 'Dezena 00' : `Dezena ${d}`, exact: true })
      .click();
  }
}

/* ── Medidas objetivas (docs/19 §1.2; evidência, não correção) ────────────── */

export interface MedidaAlvo {
  tag: string;
  rotulo: string;
  w: number;
  h: number;
}

export interface MedidasTela {
  tela: string;
  largura: number;
  alturaHeader: number | null;
  alturaPrimeiroConteudo: number | null;
  alvosMenores44: MedidaAlvo[];
  alvosMenores24: MedidaAlvo[];
  textosMenores14px: { amostras: string[]; total: number };
  fixosSticky: { tag: string; classe: string; pos: string; altura: number }[];
}

/** Mede alvos de toque (elementos interativos) < 44×44 e < 24×24.
 *  Exclui elementos `sr-only` (ex.: skip link) — não são alvos reais. */
export async function medirAlvos(page: Page): Promise<{ m44: MedidaAlvo[]; m24: MedidaAlvo[] }> {
  const alvos = (await page.evaluate(() => {
    const seletor = 'a[href], button, [role="checkbox"], input, select, summary, [role="button"]';
    const elementos = [...document.querySelectorAll<HTMLElement>(seletor)];
    return elementos
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width <= 0 || r.height <= 0 || cs.visibility === 'hidden') return false;
        // Skip links e rótulos sr-only não são alvos de toque reais.
        return !`${el.className}`.includes('sr-only');
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        const rotulo =
          (el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('title') ?? '')
            ?.trim()
            .slice(0, 34) || el.tagName.toLowerCase();
        return {
          tag: el.tagName.toLowerCase(),
          rotulo,
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      })
      .filter((a) => a.w < 44 || a.h < 44);
  })) as { tag: string; rotulo: string; w: number; h: number }[];
  return {
    m44: alvos,
    m24: alvos.filter((a) => a.w < 24 || a.h < 24),
  };
}

/** Altura do <header> (MV2-01: <= 60px no mobile). */
export async function medirHeader(page: Page): Promise<number | null> {
  return (await page.evaluate(() => {
    const header = document.querySelector('header');
    if (!header) return null;
    return Math.round(header.getBoundingClientRect().height);
  })) as number | null;
}

/** Textos com fonte < 14px (contagem + amostras). */
export async function medirTextos(page: Page): Promise<{ amostras: string[]; total: number }> {
  return (await page.evaluate(() => {
    const vistos = new Set<string>();
    const amostras: string[] = [];
    let total = 0;
    const andador = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (andador.nextNode()) {
      const no = andador.currentNode as Text;
      const el = no.parentElement;
      const texto = no.textContent?.trim();
      if (!el || !texto) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px >= 14) continue;
      total += 1;
      if (amostras.length < 10) {
        const chave = `${px}|${texto.slice(0, 30)}`;
        if (!vistos.has(chave)) {
          vistos.add(chave);
          amostras.push(`${px}px — "${texto.slice(0, 30)}" <${el.tagName.toLowerCase()}>`);
        }
      }
    }
    return { amostras, total };
  })) as { amostras: string[]; total: number };
}

/** Elementos com position sticky/fixed (potenciais cobridores de conteúdo). */
export async function medirFixos(
  page: Page,
): Promise<{ tag: string; classe: string; pos: string; altura: number }[]> {
  return (await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('*')]
      .filter((el) => {
        const cs = getComputedStyle(el);
        return cs.position === 'sticky' || cs.position === 'fixed';
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          tag: el.tagName.toLowerCase(),
          classe: (el.className ?? '').toString().slice(0, 60),
          pos: cs.position,
          altura: Math.round(r.height),
        };
      }),
  )) as { tag: string; classe: string; pos: string; altura: number }[];
}

/** Distância (px de página) até o 1º conteúdo útil da tela. */
export async function medirAlturaPrimeiroConteudo(
  page: Page,
  seletor: string,
): Promise<number | null> {
  return (await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return Math.round(r.top + window.scrollY);
  }, seletor)) as number | null;
}
