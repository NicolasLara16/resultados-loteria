'use client';

import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { BetCounter } from './BetCounter';
import { CheckerResult } from './CheckerResult';
import { NumberGrid } from './NumberGrid';
import { completarSelecao, limparSelecao, toggleDezena } from './selecao';
import { getRulesForClient } from './rules-client';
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

/**
 * Orquestrador do conferidor individual (docs/10 §2, Tela 5; Fase C).
 * - a aposta vive SOMENTE em memória (estado React) — sem storage, sem rede;
 * - validação usa `module.rules.validate` e a conferência `module.rules.check`
 *   (D14, analítica) — ambas client-side, < 16 ms;
 * - nada aqui importa src/data/** (boundaries: conferidor não toca dados).
 */
export function BetBoard({ lotteryId, draw, contest }: BetBoardProps) {
  const rules: LotteryRules | undefined = useMemo(() => getRulesForClient(lotteryId), [lotteryId]);
  const [selected, setSelected] = useState<number[]>([]);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const pick = rules?.pick ?? { min: 6, max: 20 };
  const universe = rules?.universe ?? { min: 1, max: 60 };

  const outcome: CheckOutcome | null = useMemo(() => {
    if (!rules || selected.length < pick.min || selected.length > pick.max) return null;
    const bet: Bet = { numbers: selected };
    const validacao = rules.validate(bet);
    if (!validacao.valid) {
      return null;
    }
    return rules.check(bet, draw);
  }, [rules, selected, draw, pick.min, pick.max]);

  function alternar(n: number) {
    setErroValidacao(null);
    setSelected((atual) => toggleDezena(atual, n, pick.max));
  }

  function validarAgora() {
    if (!rules) return;
    const bet: Bet = { numbers: selected };
    const validacao = rules.validate(bet);
    setErroValidacao(validacao.valid ? null : (validacao.errors[0]?.message ?? 'Aposta inválida.'));
  }

  const disabled = rules === undefined;

  return (
    <div className="space-y-6">
      <p className="text-sm text-text-muted">
        Conferindo contra o <strong>concurso {contest}</strong> ·{' '}
        {draw.drawDate.split('-').reverse().join('/')}{' '}
        {draw.status === 'parcial' && <Badge tone="neutral">rateio em apuração</Badge>}
      </p>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Marque suas dezenas</h2>
          <button
            type="button"
            onClick={() => {
              setErroValidacao(null);
              setSelected(limparSelecao());
            }}
            disabled={disabled}
            className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-surface-muted"
          >
            Limpar
          </button>
        </div>
        <div className="mt-4">
          <NumberGrid
            universe={universe}
            selectedNumbers={selected}
            drawnNumbers={selected.length >= pick.min ? draw.numbers : undefined}
            onToggleNumber={alternar}
            disabled={disabled}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setSelected((atual) => completarSelecao(atual, pick.min, universe))}
            disabled={disabled}
            className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-surface-muted"
          >
            Completar jogo
          </button>
          <button
            type="button"
            onClick={validarAgora}
            disabled={disabled}
            className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-surface-muted"
          >
            Validar aposta
          </button>
        </div>
        <p aria-live="polite" className="mt-3 text-sm text-danger">
          {erroValidacao}
        </p>
      </Card>

      <BetCounter currentCount={selected.length} minAllowed={pick.min} maxAllowed={pick.max} />

      {outcome && <CheckerResult outcome={outcome} draw={draw} />}

      <p className="text-xs text-text-muted">
        Privacidade: esta conferência acontece 100% no seu navegador. A aposta não é enviada,
        gravada ou rastreada — some ao recarregar a página.
      </p>
    </div>
  );
}
