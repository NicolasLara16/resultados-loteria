import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import '@/styles/globals.css';

/**
 * ROOT LAYOUT 2 — ferramentas/conferidor (D21).
 * ZERO scripts de terceiros: nunca importar components/ads, analytics, CMP nem
 * next/script com src externo (lint em eslint.config.mjs). CSP com nonce e
 * Cache-Control: no-store vêm de src/proxy.ts. Navegação para cá e daqui para
 * fora sempre por <a href> (documento completo), nunca next/link/router.
 */
export const metadata: Metadata = {
  title: { default: 'Conferir apostas', template: '%s | Portal de Loterias' },
};

export default function FerramentasRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
