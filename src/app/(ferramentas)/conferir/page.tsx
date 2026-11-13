import type { Metadata } from 'next';
import { connection } from 'next/server';

import { GameSelector } from '@/components/volante/GameSelector';
import { Container } from '@/components/layout/Container';
import { VOLANTE_MODALIDADES } from '@/components/volante/config';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { BetBoard } from '@/components/confere/BetBoard';
import { listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';

export const metadata: Metadata = {
  title: 'Conferir apostas',
  description:
    'Conferidor gratuito de apostas das loterias CAIXA: individual, 100% no navegador, sem cadastro e sem armazenar apostas.',
  alternates: { canonical: '/conferir' },
};

/**
 * Central do conferidor (decisão do manager: seletor + volante da Mega já
 * montado por padrão). O seletor é feito de LINKS `<a href>` (B1/D34) e o
 * volante montado é o da Mega-Sena — a habilitada com `rules` — com o
 * concurso real via SSR. Tudo em (ferramentas): CSP com nonce, zero
 * terceiros (D21/D4); a aposta nunca sai do navegador (P1).
 */
export default async function ConferirPage() {
  await connection();
  const mega = listEnabled()[0];
  const estado = mega ? await getDrawService().getLatest(mega.id) : null;

  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Conferir apostas</h1>
      <p className="mt-2 max-w-prose text-text-muted">
        Escolha a modalidade do seu volante. Tudo roda 100% no navegador: a aposta não é enviada,
        gravada ou rastreada, e some ao recarregar a página.
      </p>
      <div className="mt-6">
        <GameSelector
          modalidades={VOLANTE_MODALIDADES}
          activeSlug={mega?.slug}
          enabledSlugs={listEnabled().map((m) => m.slug)}
        />
      </div>

      {mega && estado && (
        <section aria-label="Volante da Mega-Sena" className="mt-8">
          {estado.state === 'unavailable' ? (
            <UnavailableNotice reason={estado.reason} />
          ) : estado.state === 'ok' || estado.state === 'stale' ? (
            <BetBoard lotteryId={mega.id} draw={estado.data} contest={estado.data.contest} />
          ) : null}
        </section>
      )}
    </Container>
  );
}
