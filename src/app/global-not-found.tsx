import type { Metadata } from 'next';

import '@/styles/globals.css';

/** 404 para URLs sem rota: com dois root layouts não há layout único (D21). */
export const metadata: Metadata = { title: 'Página não encontrada | Portal de Loterias' };

export default function GlobalNotFound() {
  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 text-text">
        <main>
          <h1 className="text-2xl font-bold">Página não encontrada</h1>
          <p className="mt-2 text-text-muted">O endereço acessado não existe neste portal.</p>
          {/* D21: navegação entre root layouts é sempre documento completo. */}
          <a href="/" className="mt-4 inline-flex min-h-11 items-center underline">
            Ir para o início
          </a>
        </main>
      </body>
    </html>
  );
}
