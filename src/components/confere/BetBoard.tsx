'use client';

import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { VolanteCard } from '@/components/volante/VolanteCard';
import { getApresentacaoById } from '@/components/volante/config';
import { NumberGrid } from './NumberGrid';
import { CheckerResult } from './CheckerResult';
import { getRulesForClient, getMirrorForClient } from './rules-client';
import { completarSelecao, limparSelecao } from './selecao';
import { formatBRLFromCents, formatInt } from '@/components/lottery/format';
import { betProgress, countGames, surpresinha } from '@/lotteries/core/check';
import type {
  Bet,
  CheckOutcome,
  DrawResult,
  LotteryId,
  LotteryRules,
} from '@/lotteries/core/types';

export interface BetBoardProps {
  /** Id canônico da modalidade (resolvido no servidor; docs/09 §9 item 2). */
  lotteryId: LotteryId;
  /** Concurso SSR no payload (privacidade: a aposta nunca vai ao servidor). */
  draw: DrawResult;
  /** Concurso conferido (exibido no título). */
  contest: number;
}

/** randomInt inclusivo sem viés via crypto.getRandomValues (B5; nunca Math.random). */
function randomIntInclusive(min: number, max: number): number {
  const span = max - min + 1;
  const limit = Math.floor(0x100000000 / span) * span;
  const buf = new Uint32Array(1);
  let valor: number;
  do {
    crypto.getRandomValues(buf);
    valor = buf[0] ?? 0;
  } while (valor >= limit);
  return min + (valor % span);
}

/**
 * Orquestrador do conferidor individual (docs/10 §2 Tela 5; Fase C) com o
 * VISUAL do protótipo aprovado (docs/referencia/volante-prototipo.html):
 * slip de papel à esquerda e painel "Seu jogo" à direita (empilhado <860px).
 *
 * Fonte única de regras (D42 / docs/15 §8.1): faixa, contagem, progresso,
 * preço, validação e conferência vêm SEMPRE de `rules` via `getRulesForClient`;
 * `config.ts` fornece só apresentação (nome, grid.cols e theme.token).
 * A aposta vive SOMENTE em memória (estado React) — sem storage, sem rede.
 */
export function BetBoard({ lotteryId, draw, contest }: BetBoardProps) {
  const rules: LotteryRules | undefined = useMemo(() => getRulesForClient(lotteryId), [lotteryId]);
  // Aposta-espelho (docs/12 §2.5 / docs/15 §6.1): função pura da modalidade
  // que a tem (Lotomania). A UI nunca calcula o complemento (D42).
  const espelhar = useMemo(() => getMirrorForClient(lotteryId), [lotteryId]);
  const apresentacao = getApresentacaoById(lotteryId);
  const themeToken = apresentacao?.theme.token ?? 'mega-sena';
  const lotteryName = apresentacao?.name ?? lotteryId;
  const cols = apresentacao?.grid.cols ?? 10;

  const [selected, setSelected] = useState<number[]>([]);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const pick = rules?.pick ?? { min: 6, max: 20 };
  const universe = rules?.universe ?? { min: 1, max: 60 };
  const bet: Bet = { numbers: selected };
  const progress = rules ? betProgress(bet, rules) : null;
  const limitReached = progress?.atMax ?? false;

  const validacao = rules?.validate(bet);
  const invalido = validacao && !validacao.valid && selected.length > 0;
  const mensagemErro = invalido ? (validacao.errors[0]?.message ?? null) : erroValidacao;

  const outcome: CheckOutcome | null = useMemo(() => {
    if (!rules || !betProgress(bet, rules).valid) return null;
    const aposta: Bet = { numbers: selected };
    if (!rules.validate(aposta).valid) return null;
    return rules.check(aposta, draw);
    // `bet` é derivado de `selected`; a dependência explícita evita stale closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, selected, draw]);

  const jogos = rules && selected.length >= pick.min ? countGames(bet, rules) : 0;
  const preco = jogos * (rules?.price.value ?? 0);
  const faltam = progress?.missingNumbers ?? Math.max(0, pick.min - selected.length);
  const pronto = outcome !== null;

  function alternar(n: number) {
    setErroValidacao(null);
    setSelected((atual) => {
      if (atual.includes(n)) return atual.filter((d) => d !== n);
      if (atual.length >= pick.max) return atual; // limite: painel anuncia (B6)
      return [...atual, n].sort((a, b) => a - b);
    });
  }

  function surpresinhaLocal() {
    if (!rules) return;
    setErroValidacao(null);
    const aposta = surpresinha(rules, randomIntInclusive);
    setSelected(aposta.numbers);
  }

  const status = mensagensStatus();

  function mensagensStatus(): { texto: string; ok: boolean } {
    if (mensagemErro) return { texto: mensagemErro, ok: false };
    if (faltam > 0)
      return {
        texto: `Marque mais ${faltam} ${faltam === 1 ? 'dezena' : 'dezenas'} para um jogo válido.`,
        ok: false,
      };
    if (limitReached && pick.max > pick.min)
      return { texto: `Jogo válido. Limite de ${pick.max} dezenas atingido.`, ok: true };
    return { texto: 'Jogo válido. Pronto para conferir.', ok: true };
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)]">
      {/* SLIP de papel (protótipo .slip) com a grade + ações. */}
      <VolanteCard
        name="Marque suas dezenas"
        resumo={`Conferindo contra o concurso ${contest} · ${draw.drawDate.split('-').reverse().join('/')}${draw.status === 'parcial' ? ' · rateio em apuração' : ''}`}
        themeToken={themeToken}
      >
        {draw.status === 'parcial' && (
          <p className="mb-3">
            <Badge tone="neutral">Rateio em apuração pela CAIXA</Badge>
          </p>
        )}
        <div className="mt-3">
          <NumberGrid
            universe={universe}
            totalNumbers={universe.max - universe.min + 1}
            selectedNumbers={selected}
            drawnNumbers={pronto ? draw.numbers : undefined}
            onToggleNumber={alternar}
            disabled={rules === undefined}
            limitReached={limitReached}
            cols={cols}
            themeToken={themeToken}
          />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={surpresinhaLocal}
            disabled={limitReached}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-border bg-surface px-4 text-sm font-semibold text-text hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Surpresinha
          </button>
          <button
            type="button"
            onClick={() => {
              setErroValidacao(null);
              setSelected(limparSelecao());
            }}
            disabled={selected.length === 0}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-border bg-surface px-4 text-sm font-semibold text-text hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={() =>
              setSelected((atual) =>
                completarSelecao(atual, pick.min, universe, randomIntInclusive),
              )
            }
            disabled={limitReached}
            className={`inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-border bg-surface px-4 text-sm font-semibold text-text hover:border-accent disabled:cursor-not-allowed disabled:opacity-50${espelhar ? '' : ' sm:col-span-2'}`}
          >
            Completar jogo
          </button>
          {espelhar && (
            <button
              type="button"
              // A espelho pressupõe a aposta completa (docs/12 §2.5): só com as
              // `pick.min` dezenas válidas; o complemento volta sempre válido.
              disabled={!pronto}
              onClick={() => {
                setErroValidacao(null);
                const aposta: Bet = { numbers: selected };
                const espelho = espelhar(aposta);
                setSelected(espelho.numbers);
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-border bg-surface px-4 text-sm font-semibold text-text hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              Aposta-espelho
            </button>
          )}
        </div>
      </VolanteCard>

      {/* PAINEL "Seu jogo" (protótipo .panel). */}
      <aside
        aria-label="Seu jogo"
        aria-live="polite"
        aria-atomic="true"
        className={`volante-theme theme-${themeToken} h-fit rounded-2xl border border-border bg-surface p-4 lg:sticky lg:top-4`}
      >
        <h2 className="text-xl font-extrabold tracking-tight">Seu jogo</h2>
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Dezenas marcadas">
          {selected.length > 0 ? (
            selected.map((n) => (
              <span
                key={n}
                className="grid h-9 w-9 place-items-center rounded-full bg-accent text-sm font-bold tabular-nums text-accent-ink"
              >
                {String(n).padStart(2, '0')}
              </span>
            ))
          ) : (
            <p className="text-sm text-text-muted">
              Toque nas dezenas do volante para montar o jogo.
            </p>
          )}
        </div>
        {/* Parecer adm-design (ALTA): em telas estreitas os cartões EMPILHAM
            (grid-cols-1) — valores grandes como R$ 54.264,00 (Lotofácil no
            limite) e R$ 232.560,00 (Mega) vazavam a borda do card em 2 colunas
            de ~144px. No desktop (sm:) voltam a ficar lado a lado. */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="min-w-0 rounded-xl bg-accent-soft p-2.5">
            <small className="block text-xs text-text">Dezenas marcadas</small>
            <b className="text-xl font-extrabold tabular-nums">{selected.length}</b>
          </div>
          <div className="min-w-0 rounded-xl bg-accent-soft p-2.5">
            <small className="block text-xs text-text">Valor da aposta</small>
            <b className="text-xl font-extrabold tabular-nums">
              {pronto ? formatBRLFromCents(preco) : '—'}
            </b>
          </div>
        </div>
        <p
          className={[
            'mt-3 rounded-xl p-2.5 text-sm',
            status.ok ? 'bg-accent text-accent-ink' : 'border border-border text-text-muted',
          ].join(' ')}
        >
          {status.texto}
        </p>
        <button
          type="button"
          disabled={!pronto}
          onClick={() => {
            document.getElementById('resultado-conferencia')?.scrollIntoView({ block: 'start' });
          }}
          title={pronto ? undefined : 'Marque as dezenas para habilitar a conferência.'}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-action px-4 text-sm font-semibold text-on-action hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Conferir com o resultado
        </button>
        <p className="mt-3 text-[11px] leading-snug text-text-muted">
          Preço conforme a tabela da CAIXA verificada em {rules?.price.validFrom ?? '—'} (
          {formatInt(jogos)} {jogos === 1 ? 'jogo' : 'jogos'} ×{' '}
          {formatBRLFromCents(rules?.price.value ?? 0)}). Os valores podem mudar;{' '}
          <strong>vale o preço cobrado pela CAIXA</strong>. A conferência acontece 100% no
          navegador: a aposta não é enviada, gravada ou rastreada — some ao recarregar a página.
        </p>
      </aside>

      {outcome && (
        <div id="resultado-conferencia" className="lg:col-span-2">
          <CheckerResult
            outcome={outcome}
            draw={draw}
            lotteryName={lotteryName}
            themeToken={themeToken}
          />
        </div>
      )}
    </div>
  );
}
