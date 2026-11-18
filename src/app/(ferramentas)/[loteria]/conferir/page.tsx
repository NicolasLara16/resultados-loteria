import type { Metadata } from 'next';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { Card } from '@/components/ui/Card';
import { StaleBanner } from '@/components/lottery/StaleBanner';
import { UnavailableNotice } from '@/components/lottery/UnavailableNotice';
import { UpdateStatus, resolverIndicador } from '@/components/lottery/UpdateStatus';
import { BetBoard } from '@/components/confere/BetBoard';
import { GameSelector } from '@/components/volante/GameSelector';
import { VolanteBoard } from '@/components/volante/VolanteBoard';
import { VOLANTE_MODALIDADES, eScaffold } from '@/components/volante/config';
import { getLottery, listEnabled } from '@/lotteries/core/registry';
import { getDrawService } from '@/lib/ui/draw-service';
import { absoluteUrl } from '@/lib/seo/site';

interface PageProps {
  params: Promise<{ loteria: string }>;
  searchParams: Promise<{ concurso?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) return { title: 'Página não encontrada' };
  return {
    title: `Conferir apostas da ${lottery.name} online grátis`,
    description: `Conferidor de apostas da ${lottery.name}: individual, 100% no navegador, sem cadastro e sem armazenar apostas. Indexado (D2).`,
    alternates: { canonical: absoluteUrl(`/${lottery.slug}/conferir`) }, // D62
  };
}

/**
 * Conferidor individual da modalidade (docs/10 §2 Tela 5 + docs/11 N6).
 * Dinâmico com CSP nonce (D21/D4); o concurso chega no payload SSR e a aposta
 * NUNCA sai do navegador. `?concurso=N` é público (D3).
 *
 * Estados (docs/15 §8.4 item 5 / D28): `ok`/`parcial` → volante ativo;
 * `stale` → StaleBanner acima do BetBoard; `unavailable` → aviso sem volante;
 * `not-found` (concurso inexistente na janela) → aviso claro com link para o
 * último concurso disponível (nunca área vazia sob o selo de privacidade).
 */
export default async function ConferirLoteriaPage({ params, searchParams }: PageProps) {
  await connection();
  const { loteria } = await params;
  const lottery = getLottery(loteria);
  if (!lottery) notFound();

  const volanteConfig = VOLANTE_MODALIDADES.find((m) => m.slug === lottery.slug);
  const rules = lottery.rules;
  const { concurso } = await searchParams;

  // Dados: só são buscados quando a modalidade tem regras (conferência real).
  type EstadoDraw = Awaited<ReturnType<ReturnType<typeof getDrawService>['getLatest']>>;
  let drawState: EstadoDraw | null = null;
  let status: Awaited<ReturnType<ReturnType<typeof getDrawService>['getStatus']>> = undefined;
  if (rules) {
    const service = getDrawService();
    drawState =
      concurso && /^[1-9][0-9]{0,5}$/.test(concurso)
        ? await service.getByNumber(lottery.id, Number(concurso))
        : await service.getLatest(lottery.id);
    // Status por modalidade (docs/17 §2.4): leitura tolerante, nunca lança.
    status = await service.getStatus(lottery.id);
  }
  // docs/19 §1.3 item 2: StaleBanner em modo `contexto` quando o selo do
  // UpdateStatus já anuncia "Fonte indisponível" (evita frase duplicada).
  const staleEmContexto =
    drawState?.state === 'stale' &&
    (resolverIndicador({
      status,
      dataState: drawState.state,
      reason: drawState.reason,
      expectedContest: drawState.expectedContest,
    }).selo?.fonteIndisponivel ??
      false);

  // Carimbo de fallback do SNAPSHOT (docs/18 §7.4): `checkedAt` real do meta,
  // nunca o relógio do request. Com narrowing explícito da união DataState.
  let carimboFallback: string | null = null;
  if (drawState && (drawState.state === 'ok' || drawState.state === 'stale')) {
    carimboFallback = drawState.snapshot.checkedAt || drawState.data.source.fetchedAt;
  }

  const titulo = `Conferir apostas da ${lottery.name}`;

  return (
    <Container apertado className="py-4 md:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">{titulo}</h1>

      <div className="mt-4 md:mt-6">
        <GameSelector
          modalidades={VOLANTE_MODALIDADES}
          activeSlug={lottery.slug}
          enabledSlugs={listEnabled().map((m) => m.slug)}
        />
      </div>

      {rules && (
        <div className="mt-4 md:mt-6">
          {/* docs/19 §1.3 item 1: no conferidor, abaixo da descrição e acima
              do volante — 100% SSR, sem script nem telemetria (D21). */}
          <UpdateStatus
            status={status}
            dataState={drawState?.state ?? 'unavailable'}
            reason={drawState?.state === 'stale' ? drawState.reason : null}
            expectedContest={drawState?.state === 'stale' ? drawState.expectedContest : null}
            carimboFallback={carimboFallback}
            themeToken={lottery.slug}
          />
        </div>
      )}

      {rules && drawState?.state === 'unavailable' && (
        <div className="mt-6 space-y-4">
          <UnavailableNotice reason={drawState.reason} />
          {/* docs/10 §4.1 item 3: indisponível → volante desabilitado. */}
          <p className="text-sm text-text-muted">
            O volante fica desabilitado enquanto não houver resultado íntegro para conferir.
          </p>
        </div>
      )}

      {rules && drawState?.state === 'not-found' && (
        <Card className="mt-6">
          <h2 className="text-lg font-semibold">Concurso não encontrado</h2>
          <p className="mt-2 text-sm text-text-muted">
            O concurso {concurso} não está disponível na janela recente de {lottery.name}. Escolha
            outro concurso ou confira o último resultado homologado.
          </p>
          {/* D21: cruza root layout — documento completo, nunca next/link. */}
          <p className="mt-3">
            <a href={`/${lottery.slug}/conferir`} className="underline-offset-2 hover:underline">
              Conferir o último concurso disponível
            </a>
          </p>
        </Card>
      )}

      {rules && (drawState?.state === 'ok' || drawState?.state === 'stale') && (
        <div className="mt-4 md:mt-6">
          {drawState.state === 'stale' && (
            <div className="mb-4">
              <StaleBanner
                reason={drawState.reason}
                drawDate={drawState.data.drawDate}
                expectedContest={drawState.expectedContest}
                modo={staleEmContexto ? 'contexto' : 'completo'}
                ultimoContest={drawState.data.contest}
              />
            </div>
          )}
          <BetBoard lotteryId={lottery.id} draw={drawState.data} contest={drawState.data.contest} />
        </div>
      )}

      {!rules && volanteConfig && eScaffold(volanteConfig) && (
        <div className="mt-6">
          <VolanteBoard config={volanteConfig} />
        </div>
      )}

      {/* MV2-02: selo de zona seguro como faixa DISCRETA de 1 linha, ABAIXO
          do volante (docs/02 §4.4 item 3; docs/19 §6.4 — a faixa deixava de
          empurrar o volante para fora da 1ª dobra no mobile). */}
      <p className="mt-6 border-t border-border pt-2 pb-[max(4.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] text-xs text-text-muted lg:pb-0">
        <strong>Zona segura e privada:</strong> esta ferramenta opera 100% no seu navegador. Nenhuma
        aposta é transmitida, gravada ou rastreada, e esta rota é livre de anúncios e telemetria.
      </p>
    </Container>
  );
}
