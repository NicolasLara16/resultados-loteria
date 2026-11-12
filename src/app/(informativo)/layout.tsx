import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import '@/styles/globals.css';

/**
 * ROOT LAYOUT 1 — páginas informativas (D21).
 * Único lugar onde AdSlot/AdSense/CMP poderão existir, e só após o gate de
 * anúncios do C5 (M6). Não existe app/layout.tsx comum.
 */
export const metadata: Metadata = {
  title: { default: 'Portal de Loterias', template: '%s | Portal de Loterias' },
};

export default function InformativoRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
