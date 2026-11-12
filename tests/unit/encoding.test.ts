import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Guarda de encoding (revisão do L3): todo arquivo de texto do repositório é
 * UTF-8 SEM BOM e sem "mojibake" (UTF-8 lido como Windows-1252 e regravado:
 * acentos viram pares como U+00C3 U+00A1 e setas viram U+00E2 U+2020 U+2019). Barato: só lê arquivos.
 */
const ROOT = process.cwd();
const DIRS = ['src', 'tests', 'docs', 'scripts'];
const EXTENSIONS = /\.(ts|tsx|mts|mjs|cjs|js|json|md|css|txt|yml|yaml)$/;
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'coverage']);

/**
 * Sequências típicas de UTF-8 decodificado como Windows-1252:
 * - U+00C3 ou U+00C2 seguidos de um caractere U+00A0–U+00BF (acentos, "ç", "§");
 * - U+00E2 seguido de U+20AC ou U+2020 (travessão, aspas tipográficas, setas);
 * - U+FFFD (caractere de substituição).
 * "NÃO"/"SÃO" (U+00C3 + letra ASCII) é português legítimo e não casa.
 */
const MOJIBAKE = /[\u00C3\u00C2][\u00A0-\u00BF]|\u00E2[\u20AC\u2020]|\uFFFD/;

function listFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : listFiles(path);
    return EXTENSIONS.test(entry.name) ? [path] : [];
  });
}

const files = DIRS.flatMap((d) => listFiles(join(ROOT, d)));

describe('encoding: UTF-8 sem BOM e sem mojibake', () => {
  it('encontra arquivos para verificar', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('nenhum arquivo começa com BOM (EF BB BF)', () => {
    const withBom = files.filter((f) => {
      const head = readFileSync(f).subarray(0, 3);
      return head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
    });
    expect(withBom.map((f) => relative(ROOT, f))).toEqual([]);
  });

  it('nenhum arquivo é UTF-8 inválido ou tem mojibake', () => {
    const problems: string[] = [];
    const decoder = new TextDecoder('utf-8', { fatal: true });
    for (const f of files) {
      let text: string;
      try {
        text = decoder.decode(readFileSync(f));
      } catch {
        problems.push(`${relative(ROOT, f)}: não é UTF-8 válido`);
        continue;
      }
      text.split('\n').forEach((line, i) => {
        const match = MOJIBAKE.exec(line);
        if (match) problems.push(`${relative(ROOT, f)}:${i + 1}: "${match[0]}"`);
      });
    }
    expect(problems).toEqual([]);
  });
});
