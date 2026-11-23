import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ImageResponse } from 'next/og';
import { notFound } from 'next/navigation';

import { corDaModalidade } from '@/components/lottery/og-theme';
import { getLottery, listEnabled } from '@/lotteries/core/registry';
import { SITE_NAME } from '@/lib/seo/site';

/**
 * `opengraph-image` POR MODALIDADE (Etapa F; docs/18 §1.7/§4 linha 10, D60):
 * 1200×630 via `next/og` (satori — sem sharp), nome da modalidade + cor do
 * token + nome do portal. SEM logo, marca ou cores oficiais da CAIXA (B3).
 * Herdada por concurso/histórico/editoriais do segmento — NADA por concurso
 * (D60: OG estático por modalidade). Fora de `listEnabled()` → 404.
 */

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Portal de Loterias — resultados e conferência gratuita';
export const runtime = 'nodejs';

const TOKENS_CSS = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');

export function generateStaticParams() {
  return listEnabled().map((m) => ({ loteria: m.slug }));
}

export default async function OgImage({ params }: { params: Promise<{ loteria: string }> }) {
  const { loteria } = await params;
  const mod = getLottery(loteria);
  if (!mod) notFound();

  // tokens.css indexa por SLUG (`--semantic-lottery-mega-sena`, docs/11 §2.2).
  // Fallback apenas neutro do portal (zero hex de modalidade em TypeScript).
  const cor = corDaModalidade(TOKENS_CSS, mod.slug) ?? '#0f172a';
  const nome = mod.name;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        background: 'linear-gradient(135deg, #fffdf7 0%, #f4efe2 100%)',
        padding: 72,
        borderLeft: `24px solid ${cor}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          fontSize: 30,
          color: '#0f172a',
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 9999,
            background: cor,
            display: 'flex',
          }}
        />
        <div style={{ display: 'flex', fontWeight: 700 }}>{SITE_NAME}</div>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: 88,
            fontWeight: 800,
            color: cor,
            letterSpacing: '-0.02em',
          }}
        >
          {nome}
        </div>
        <div style={{ display: 'flex', fontSize: 36, color: '#0f172a' }}>
          Resultados oficiais e conferência 100% no navegador
        </div>
      </div>
    </div>,
    size,
  );
}
