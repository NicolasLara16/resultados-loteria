/**
 * Prova (D32 / N5a): nenhum arquivo de produção em `src/data/**` nem
 * `scripts/ingest.ts` importa `megasena` diretamente — todo despacho passa
 * pelo registry (`getById` / `listWithData`).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === '__tests__') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (full.endsWith('.ts') && !full.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('D32 / N5a: despacho pelo registry sem import direto de megasena', () => {
  it('nenhum arquivo de src/data/** nem scripts/ingest.ts importa ../megasena', () => {
    const files = [
      ...collectTsFiles(join(process.cwd(), 'src', 'data')),
      join(process.cwd(), 'scripts', 'ingest.ts'),
    ];
    expect(files.length).toBeGreaterThan(0);

    const directImportRe = /(?:from|import)\s+['"][^'"]*megasena[^'"]*['"]/;
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content, `${file} não pode importar megasena diretamente`).not.toMatch(directImportRe);
    }
  });
});
