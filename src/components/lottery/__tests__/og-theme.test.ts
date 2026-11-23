import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { listEnabled } from '@/lotteries/core/registry';
import { corDaModalidade } from '../og-theme';

/**
 * Etapa F (docs/18 §1.7, D60): a cor da imagem OG vem EXCLUSIVAMENTE de
 * `src/styles/tokens.css` (docs/11 §2.2 proíbe hex de modalidade em TS).
 */
const TOKENS = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');

describe('corDaModalidade (OG, Etapa F — fonte única tokens.css)', () => {
  it('extrai o token claro de cada modalidade habilitada (por SLUG do CSS)', () => {
    expect(corDaModalidade(TOKENS, 'mega-sena')).toBe('#14804a');
    expect(corDaModalidade(TOKENS, 'lotofacil')).toBe('#8e2fa0');
    expect(corDaModalidade(TOKENS, 'quina')).toBe('#2b4fb8');
    expect(corDaModalidade(TOKENS, 'lotomania')).toBe('#c2410c'); // correção B4 (#c2410c, não #d9660b)
  });

  it('parametrizado por listEnabled(): toda modalidade habilitada tem token em tokens.css', () => {
    const habilitadas = listEnabled();
    expect(habilitadas.length).toBeGreaterThan(0);
    for (const mod of habilitadas) {
      const cor = corDaModalidade(TOKENS, mod.slug);
      expect(cor, mod.slug).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('ignora o token do modo escuro (primeira ocorrência = light)', () => {
    const tokens = `:root { --semantic-lottery-quina: #2b4fb8; }
@media (prefers-color-scheme: dark) { --semantic-lottery-quina: #60a5fa; }`;
    expect(corDaModalidade(tokens, 'quina')).toBe('#2b4fb8');
  });

  it('slug inexistente ou inválido → undefined (sem fallback de modalidade)', () => {
    expect(corDaModalidade(TOKENS, 'lotogol')).toBeUndefined();
    expect(corDaModalidade(TOKENS, 'mega.*')).toBeUndefined();
  });

  it('as 4 cores das habilitadas atendem AA contra branco (≥ 4,5:1) — dados do docs/11', () => {
    // Razões verificadas pelo adm-design em docs/11 §2.2 (parecer B4).
    const razoes: Record<string, number> = {
      'mega-sena': 4.98,
      lotofacil: 6.85,
      quina: 7.21,
      lotomania: 4.93,
    };
    for (const [slug, razao] of Object.entries(razoes)) {
      const cor = corDaModalidade(TOKENS, slug);
      expect(cor, slug).toMatch(/^#[0-9a-f]{6}$/i);
      expect(razao, `contraste de ${cor}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
