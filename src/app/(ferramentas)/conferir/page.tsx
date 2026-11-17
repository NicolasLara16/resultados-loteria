import type { Metadata } from 'next';
import { connection } from 'next/server';

import { GameSelector } from '@/components/volante/GameSelector';
import { Container } from '@/components/layout/Container';
import { VOLANTE_MODALIDADES } from '@/components/volante/config';
import { StaleBanner } from '@/components/lottery/StaleBanner';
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
 * Central do conferidor (docs/15 §8.4 item 3): seletor + volante da PRIMEIRA
 * modalidade habilitada (`listEnabled()[0]`), genérico — sem "Volante da
 * Mega-Sena" hardcoded. O seletor é feito de LINKS `<a href>` (B1/D34) e o
 * concurso real vem via SSR. Tudo em (ferramentas): CSP com nonce, zero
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
        <section aria-label={`Volante da ${mega.name}`} className="mt-8">
          {estado.state === 'unavailable' ? (
            <UnavailableNotice reason={estado.reason} />
          ) : estado.state === 'ok' || estado.state === 'stale' ? (
            <div>
              {/* docs/15 §8.4 item 5: `stale` exibe o StaleBanner no conferidor
                  também na raiz /conferir (mesma regra de /[loteria]/conferir). */}
              {estado.state === 'stale' && (
                <div className="mb-4">
                  <StaleBanner
                    reason={estado.reason}
                    drawDate={estado.data.drawDate}
                    expectedContest={estado.expectedContest}
                  />
                </div>
              )}
              <BetBoard lotteryId={mega.id} draw={estado.data} contest={estado.data.contest} />
            </div>
          ) : null}
        </section>
      )}
    </Container>
  );
}
