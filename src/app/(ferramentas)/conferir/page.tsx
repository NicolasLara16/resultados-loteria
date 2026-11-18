import type { Metadata } from 'next';
import { connection } from 'next/server';

import { GameSelector } from '@/components/volante/GameSelector';
import { Container } from '@/components/layout/Container';
import { VOLANTE_MODALIDADES } from '@/components/volante/config';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { BetBoard } from '@/components/confere/BetBoard';
import { listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { absoluteUrl } from '@/lib/seo/site';

export const metadata: Metadata = {
  title: 'Conferir apostas',
  description:
    'Conferidor gratuito de apostas das loterias CAIXA: individual, 100% no navegador, sem cadastro e sem armazenar apostas.',
  alternates: { canonical: absoluteUrl('/conferir') }, // D62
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
  const service = getDrawService();
  const estado = mega ? await service.getLatest(mega.id) : null;
  // Status por modalidade (docs/17 §2.4): leitura tolerante, nunca lança.
  const status = mega ? await service.getStatus(mega.id) : undefined;

  return (
    <Container apertado className="py-4 md:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Conferir apostas</h1>
      <p className="mt-1 max-w-prose text-sm text-text-muted">
        Escolha a modalidade do seu volante. Tudo roda 100% no navegador: a aposta não é enviada,
        gravada ou rastreada, e some ao recarregar a página.
      </p>
      <div className="mt-4 md:mt-6">
        <GameSelector
          modalidades={VOLANTE_MODALIDADES}
          activeSlug={mega?.slug}
          enabledSlugs={listEnabled().map((m) => m.slug)}
        />
      </div>

      {mega && (
        <div className="mt-4 md:mt-6">
          {/* docs/19 §1.3 item 1: no conferidor, abaixo da descrição e acima
              do volante — 100% SSR, sem script nem telemetria (D21). */}
          <UpdateStatus
            status={status}
            dataState={estado?.state ?? 'unavailable'}
            reason={estado?.state === 'stale' ? estado.reason : null}
            expectedContest={estado?.state === 'stale' ? estado.expectedContest : null}
            carimboFallback={
              estado?.state === 'ok' || estado?.state === 'stale' ? estado.snapshot.checkedAt : null
            }
            themeToken={mega.slug}
          />
        </div>
      )}

      {mega && estado && (
        <section aria-label={`Volante da ${mega.name}`} className="mt-4 md:mt-8">
          {estado.state === 'unavailable' ? (
            <UnavailableNotice reason={estado.reason} />
          ) : estado.state === 'ok' || estado.state === 'stale' ? (
            <div>
              {/* docs/15 §8.4 item 5 + docs/19 §1.3 item 2: `stale` exibe o
                  StaleBanner (modo `contexto` quando o selo do UpdateStatus
                  já anuncia "Fonte indisponível"). */}
              {estado.state === 'stale' && (
                <div className="mb-4">
                  <StaleBanner
                    reason={estado.reason}
                    drawDate={estado.data.drawDate}
                    expectedContest={estado.expectedContest}
                    modo={
                      resolverIndicador({
                        status,
                        dataState: estado.state,
                        reason: estado.reason,
                        expectedContest: estado.expectedContest,
                      }).selo?.fonteIndisponivel
                        ? 'contexto'
                        : 'completo'
                    }
                    ultimoContest={estado.data.contest}
                  />
                </div>
              )}
              <BetBoard lotteryId={mega.id} draw={estado.data} contest={estado.data.contest} />
            </div>
          ) : null}
        </section>
      )}

      {/* MV2-02 (correção adm-design M2): faixa discreta de zona segura
          ABAIXO do volante também aqui em /conferir, com padding-bottom
          compensando a barra sticky (lg:pb-0 — a barra some >= 1024px). */}
      <p className="mt-6 border-t border-border pt-2 pb-[max(4.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] text-xs text-text-muted lg:pb-0">
        <strong>Zona segura e privada:</strong> esta ferramenta opera 100% no seu navegador. Nenhuma
        aposta é transmitida, gravada ou rastreada, e esta rota é livre de anúncios e telemetria.
      </p>
    </Container>
  );
}
