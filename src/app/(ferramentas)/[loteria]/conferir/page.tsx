import { notFound } from 'next/navigation';
import { connection } from 'next/server';

/**
 * Conferidor de uma modalidade (D21): dinâmico, CSP com nonce, sem terceiros.
 * C0: nenhuma modalidade habilitada, então responde 404.
 */
export default async function ConferirLoteriaPage() {
  await connection();
  notFound();
}
