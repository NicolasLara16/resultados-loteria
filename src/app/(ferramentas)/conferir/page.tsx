import type { Metadata } from 'next';
import { connection } from 'next/server';

export const metadata: Metadata = { title: 'Conferir apostas' };

/**
 * Seleção de modalidade (D21). Renderização dinâmica obrigatória: a CSP com
 * nonce precisa de uma resposta por requisição.
 */
export default async function ConferirPage() {
  await connection();
  return (
    <main>
      <h1>Conferir apostas</h1>
      <p>Em construção.</p>
      <a href="/">Voltar ao início</a>
    </main>
  );
}
