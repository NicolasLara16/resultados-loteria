import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';

import '@/styles/globals.css';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { SkipLink } from '@/components/layout/SkipLink';

/** Inter self-hosted pelo next/font (docs/03 §5): zero requisição a terceiros. */
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-inter',
});

/**
 * ROOT LAYOUT 1 — páginas informativas (D21).
 * Único lugar onde AdSlot/AdSense/CMP poderão existir, e só após o gate de
 * anúncios do C5 (M6). Não existe app/layout.tsx comum.
 */
export const metadata: Metadata = {
  metadataBase: process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined,
  title: { default: 'Portal de Loterias', template: '%s | Portal de Loterias' },
  description:
    'Resultados e conferência de loterias CAIXA, gratuito, sem cadastro: a conferência roda 100% no seu navegador.',
};

export default function InformativoRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="flex min-h-dvh flex-col">
        <SkipLink />
        <Header />
        <main id="conteudo" className="flex-1">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
