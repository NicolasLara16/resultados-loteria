import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';

import '@/styles/globals.css';
import { Header } from '@/components/layout/Header';
import { SkipLink } from '@/components/layout/SkipLink';
import { metadataBaseUrl } from '@/lib/site-url';

/**
 * Inter self-hosted (docs/03 §5). Repetida aqui para que cada root layout
 * carregue a MESMA fonte no CSS crítico — não é script de terceiro (o
 * next/font emite fontes locais).
 */
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-inter',
});

/**
 * ROOT LAYOUT 2 — ferramentas/conferidor (D21).
 * ZERO scripts de terceiros: nunca importar components/ads, analytics, CMP nem
 * next/script com src externo (lint em eslint.config.mjs). CSP com nonce e
 * Cache-Control: no-store vêm de src/proxy.ts. Navegação para cá e daqui para
 * fora sempre por <a href> (documento completo), nunca next/link/router.
 */
export const metadata: Metadata = {
  metadataBase: metadataBaseUrl(), // D62: só SITE_URL, nunca o Host
  title: { default: 'Conferir apostas', template: '%s | Portal de Loterias' },
};

export default function FerramentasRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="flex min-h-dvh flex-col">
        <SkipLink />
        <Header />
        <main id="conteudo" className="flex-1">
          {children}
        </main>
      </body>
    </html>
  );
}
