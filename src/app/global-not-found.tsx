import type { Metadata } from 'next';

import '@/styles/globals.css';

/** 404 para URLs sem rota: com dois root layouts não há layout único (D21). */
export const metadata: Metadata = { title: 'Página não encontrada | Portal de Loterias' };

export default function GlobalNotFound() {
  return (
    <html lang="pt-BR">
      <body>
        <main>
          <h1>Página não encontrada</h1>
          <a href="/">Ir para o início</a>
        </main>
      </body>
    </html>
  );
}
