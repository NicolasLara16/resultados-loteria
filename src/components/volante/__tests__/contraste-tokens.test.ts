import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * GUARDA DE CONTRASTE dos tokens do volante (parecer B4, docs/11 §2.2):
 * lê os hex de src/styles/tokens.css e prova, por modalidade e por tema:
 * - dígito (--semantic-on-lottery) sobre o accent: >= 4,5:1 (WCAG 1.4.3);
 * - accent sobre o papel do cartão: >= 3:1 (WCAG 1.4.11, não-texto).
 * Qualquer cor nova que rebaixe o contraste quebra este teste (o docs/11
 * declarava 4,6:1 para a Lotomania #d9660b e o real era 3,59:1).
 */

const CAMINHO_TOKENS = 'src/styles/tokens.css';
const SLUGS = [
  'mega-sena',
  'lotofacil',
  'quina',
  'lotomania',
  'dupla-sena',
  'timemania',
  'dia-de-sorte',
  'mais-milionaria',
] as const;

function luminancia(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
}

function contraste(fg: string, bg: string): number {
  const l1 = luminancia(fg);
  const l2 = luminancia(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extrair(css: string, varName: string, secao: 'root' | 'dark'): string | undefined {
  const idxTheme = css.indexOf('@theme inline {');
  const bloco =
    secao === 'dark'
      ? css.slice(css.indexOf('prefers-color-scheme: dark'), idxTheme)
      : css.slice(0, Math.min(css.indexOf('prefers-color-scheme: dark'), idxTheme));
  const m = bloco.match(new RegExp(`--semantic-lottery-${varName}:\\s*(#[0-9a-fA-F]{6})`));
  return m?.[1];
}

describe('contraste dos tokens do volante (parecer B4)', () => {
  const css = readFileSync(CAMINHO_TOKENS, 'utf8');
  const onLight = css.match(/--semantic-on-lottery:\s*(#[0-9a-fA-F]{6})/)?.[1];
  const paperLight = '#fffdf7';
  const paperDark = '#20262c';

  it('o token on-lottery existe (claro e escuro)', () => {
    expect(onLight).toBe('#ffffff');
    expect(css).toMatch(/--semantic-on-lottery:\s*#0f172a/);
  });

  for (const slug of SLUGS) {
    it(`${slug}: dígito >= 4,5:1 e accent sobre papel >= 3:1 (claro e escuro)`, () => {
      const claro = extrair(css, slug, 'root');
      const escuro = extrair(css, slug, 'dark');
      expect(claro).toBeTruthy();
      expect(escuro).toBeTruthy();

      // Claro: branco (on-lottery) sobre accent.
      const claroOn = contraste(onLight!, claro!);
      expect(
        claroOn,
        `${slug} claro: branco sobre ${claro} = ${claroOn.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
      // Claro: accent sobre o papel (elemento gráfico).
      const claroPaper = contraste(claro!, paperLight);
      expect(
        claroPaper,
        `${slug} claro: accent sobre papel = ${claroPaper.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(3);

      // Escuro: slate-900 sobre accent (docs/12/parecer).
      const escuroInk = contraste('#0f172a', escuro!);
      expect(
        escuroInk,
        `${slug} escuro: ink sobre ${escuro} = ${escuroInk.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
      const escuroPaper = contraste(escuro!, paperDark);
      expect(
        escuroPaper,
        `${slug} escuro: accent sobre papel = ${escuroPaper.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(3);
    });
  }

  it('a Lotomania clara NÃO é mais o #d9660b que falhava AA (3,59:1)', () => {
    expect(css).not.toMatch(/--semantic-lottery-lotomania:\s*#d9660b/i);
  });
});

/**
 * docs/15 §8.4 item 1 (achado crítico da baseline): `--color-paper` era HEX
 * LITERAL em `@theme inline`, então Tailwind resolvia `.bg-paper` estaticamente
 * e o volante NÃO escurecia no dark. A correção exige REFERÊNCIA semântica.
 */
describe('papel do volante troca de tema (docs/15 §8.4 item 1)', () => {
  const css = readFileSync(CAMINHO_TOKENS, 'utf8');
  const themeInline = css.slice(css.indexOf('@theme inline {'));

  it('@theme inline publica var(--semantic-paper), não hex literal', () => {
    expect(themeInline).toMatch(/--color-paper:\s*var\(--semantic-paper\)/);
    expect(themeInline).toMatch(/--color-paper-line:\s*var\(--semantic-paper-line\)/);
    expect(themeInline.slice(0, themeInline.indexOf('}'))).not.toMatch(
      /--color-paper:\s*#[0-9a-fA-F]{6}/,
    );
  });

  it(':root e dark definem os dois pares semânticos', () => {
    const root = css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)'));
    const dark = css.slice(
      css.indexOf('@media (prefers-color-scheme: dark)'),
      css.indexOf('@theme inline {'),
    );
    expect(root).toMatch(/--semantic-paper:\s*#fffdf7/);
    expect(root).toMatch(/--semantic-paper-line:\s*#e7dfc9/);
    expect(dark).toMatch(/--semantic-paper:\s*#20262c/);
    expect(dark).toMatch(/--semantic-paper-line:\s*#39424b/);
  });

  it('o utilitário volante-theme também referencia (sem redefinição hex)', () => {
    const util = css.slice(css.indexOf('@utility volante-theme {'));
    expect(util).toMatch(/--color-paper:\s*var\(--semantic-paper\)/);
    expect(util).not.toMatch(/--color-paper:\s*#[0-9a-fA-F]{6}/);
  });
});

/**
 * Par do banner de aviso (StaleBanner/FallbackWarning): `text-warning` sobre
 * `bg-warning/10` (10% do warning sobre o fundo da página). WCAG 1.4.3 AA =
 * 4,5:1 para texto de 14px; a borda (não-texto, WCAG 1.4.11) exige 3:1.
 * O par claro era Amber 700 #b45309 (~4,2:1) e reprovava no axe.
 */
describe('contraste do par do banner de aviso (text-warning sobre bg-warning/10)', () => {
  const css = readFileSync(CAMINHO_TOKENS, 'utf8');

  function extrairToken(nome: string, secao: 'root' | 'dark'): string {
    const idxDark = css.indexOf('prefers-color-scheme: dark');
    const idxTheme = css.indexOf('@theme inline {');
    const bloco =
      secao === 'dark'
        ? css.slice(idxDark, idxTheme)
        : css.slice(0, Math.min(idxDark === -1 ? Infinity : idxDark, idxTheme));
    const m = bloco.match(new RegExp(`--semantic-${nome}:\\s*(#[0-9a-fA-F]{6})`));
    expect(m?.[1], `token --semantic-${nome} (${secao}) deve existir`).toBeTruthy();
    return m![1]!;
  }

  /** Mistura alpha do fg sobre o bg (o que o navegador compõe em bg-warning/10). */
  function blend(fg: string, alpha: number, bg: string): string {
    const mix = (f: number, b: number): string =>
      Math.round(alpha * f + (1 - alpha) * b)
        .toString(16)
        .padStart(2, '0');
    const f = fg.replace('#', '');
    const b = bg.replace('#', '');
    const canais = [0, 2, 4].map((i) =>
      mix(parseInt(f.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16)),
    );
    return `#${canais.join('')}`;
  }

  it('texto do aviso >= 4,5:1 e borda >= 3:1, no CLARO e no ESCURO', () => {
    const warningClaro = extrairToken('warning', 'root');
    const bgClaro = extrairToken('bg', 'root');
    const warningEscuro = extrairToken('warning', 'dark');
    const bgEscuro = extrairToken('bg', 'dark');

    for (const [tema, warning, bg] of [
      ['claro', warningClaro, bgClaro],
      ['escuro', warningEscuro, bgEscuro],
    ] as const) {
      const fundoTingido = blend(warning, 0.1, bg);
      const texto = contraste(warning, fundoTingido);
      expect(
        texto,
        `${tema}: text-warning (${warning}) sobre bg-warning/10 (${fundoTingido}) = ${texto.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
      const borda = contraste(warning, bg);
      expect(
        borda,
        `${tema}: border-warning (${warning}) sobre o fundo (${bg}) = ${borda.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('o warning claro NÃO é mais o Amber 700 #b45309 que reprovava no axe (~4,2:1)', () => {
    expect(css).not.toMatch(/--semantic-warning:\s*#b45309/i);
  });
});
