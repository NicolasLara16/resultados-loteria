import { Ball } from '@/components/lottery/Ball';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { formatBRLFromCents, formatInt } from '@/components/lottery/format';
import { getApresentacaoById } from '@/components/volante/config';
import type { CheckOutcome, DrawResult, TierWin } from '@/lotteries/core/types';

export interface CheckerResultProps {
  outcome: CheckOutcome;
  draw: DrawResult;
  /** Nome canônico vindo da apresentação (docs/15 §8.1 item 4). */
  lotteryName?: string;
  /** Sufixo do token de cor da modalidade (nunca `theme-mega-sena` fixo). */
  themeToken?: string;
}

/**
 * Resumo da conferência (docs/10 §3.6): veredito analítico de UMA aposta
 * contra UM concurso, consumindo rigorosamente o `CheckOutcome` do L1.
 * Região aria-live="polite" + aria-atomic (docs/10 §5.2); D9/D20:
 * - `prizeStatus === 'em-apuração'`: acertos sim, valores aguardam rateio;
 * - `estimatedTotalCents`: sempre com o aviso do bilhete oficial;
 * - todas as faixas com count 0: mensagem amigável "Não foi premiado…".
 */
export function CheckerResult({
  outcome,
  draw,
  lotteryName,
  themeToken = 'mega-sena',
}: CheckerResultProps) {
  const premiado = outcome.wins.some((w) => w.count > 0);
  const emApuracao = outcome.prizeStatus === 'em-apuracao';
  const nome = lotteryName ?? getApresentacaoById(draw.lottery)?.name ?? draw.lottery;

  const anuncio = premiado
    ? `Resultado da conferência: você acertou ${outcome.hits} dezenas da ${nome}. ${resumoFaixas(outcome)}`
    : `Resultado da conferência: não foi premiado neste concurso. Você acertou ${outcome.hits} dezena(s).`;

  return (
    <div aria-live="polite" aria-atomic="true">
      <Card>
        {/* UX-5 (MV2-07): alvo de foco programático — "Ver resultado"/"Conferir"
            levam o foco aqui (scroll-margin compensa a barra sticky, MV2-03). */}
        <h3
          id="titulo-resultado-conferencia"
          tabIndex={-1}
          className="text-lg font-semibold focus:outline-2 focus:outline-offset-4 focus:outline-focus"
        >
          Resultado da conferência
        </h3>
        <p className="mt-1 text-sm text-text-muted">
          Aposta de {formatInt(outcome.games)} jogo(s) simples equivalente(s) · acertos:{' '}
          {outcome.hits}.
        </p>

        <div className="mt-3">
          <p className="text-sm font-medium">Dezenas acertadas</p>
          {outcome.matchedNumbers.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Dezenas acertadas">
              {outcome.matchedNumbers.map((n) => (
                <li key={n}>
                  <Ball number={n} size="md" themeToken={themeToken} hit />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-text-muted">Nenhuma dezena sorteada acertada.</p>
          )}
        </div>

        <div className="mt-4">
          {emApuracao && (
            <p className="mb-2">
              <Badge tone="neutral">Rateio em apuração pela CAIXA</Badge>{' '}
              <span className="text-sm text-text-muted">
                Dezenas conferidas com sucesso; o valor aguarda a homologação do rateio.
              </span>
            </p>
          )}
          {premiado ? (
            <ul className="space-y-1 text-sm">
              {outcome.wins.map((w) => (
                <li key={w.tier} className={w.count > 0 ? '' : 'text-text-muted'}>
                  {rotuloFaixa(w)}:{' '}
                  {w.count > 0 ? (
                    <>
                      {formatInt(w.count)} {w.count === 1 ? 'cota' : 'cotas'}
                      {w.unitPrizeCents !== null &&
                        ` · ${formatBRLFromCents(w.count * w.unitPrizeCents)}`}
                      {emApuracao && ' (valor em apuração)'}
                    </>
                  ) : (
                    'sem prêmio nesta faixa'
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">
              Não foi premiado neste concurso. Você acertou {outcome.hits}{' '}
              {outcome.hits === 1 ? 'dezena' : 'dezenas'}.
            </p>
          )}
          {outcome.estimatedTotalCents !== null && (
            <p className="mt-2 text-sm">
              <strong>Estimativa total: {formatBRLFromCents(outcome.estimatedTotalCents)}</strong>
            </p>
          )}
          <p className="mt-2 text-xs text-text-muted">
            Estimativa baseada no rateio oficial. O comprovante oficial para resgate é o bilhete
            impresso da CAIXA.
          </p>
        </div>

        <p className="sr-only">{anuncio}</p>
      </Card>
    </div>
  );
}

/**
 * Rótulo da faixa a partir do TierWin do N1 (docs/12 §1):
 * - kind 'hits': "{label} ({hits} acertos)" — label é a fonte oficial;
 * - EXCEÇÃO (parecer adm-design): quando o label JÁ É a contagem oficial
 *   ("15 acertos" da Lotofácil; futuro "20 acertos" da Lotomania), exibe o
 *   label uma única vez — nunca "15 acertos (15 acertos)";
 * - kind 'extra' (Time do Coração, Mês da Sorte, trevos): exibe SOMENTE o
 *   label — faixa de extra não tem contagem de dezenas.
 */
function rotuloFaixa(w: TierWin): string {
  if (w.kind === 'extra' || w.hits === null) return w.label;
  if (w.label === `${w.hits} acertos`) return w.label;
  return `${w.label} (${w.hits} acertos)`;
}

function resumoFaixas(outcome: CheckOutcome): string {
  const premiadas = outcome.wins.filter((w) => w.count > 0);
  return premiadas.map((w) => `${w.count} ${rotuloFaixa(w)}`).join(' · ');
}
