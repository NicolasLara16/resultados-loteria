'use client';

import { formatBRLFromCents } from '@/components/lottery/format';
import { jogosEquivalentes, precoEmCentavos } from './precificar';
import type { VolanteScaffoldConfig } from './config';

export interface SeuJogoPanelProps {
  config: VolanteScaffoldConfig;
  selected: readonly number[];
  trevos?: number;
  onClear: () => void;
  onSurpresinha: () => void;
}

/**
 * Painel lateral "Seu jogo" do volante realista (protótipo .panel + docs/11
 * §6.1 item 5/§10 + parecer B2): bolas marcadas, contagem, "Valor da aposta"
 * (jogos × tabela versionada em centavos D27, SOMENTE com aposta válida e
 * sem inferência), status e ações. Região aria-live (docs/11 §8.2).
 * Cores via .theme-<token> (CSP-safe, sem style inline).
 */
export function SeuJogoPanel({
  config,
  selected,
  trevos = 0,
  onClear,
  onSurpresinha,
}: SeuJogoPanelProps) {
  const faltam = Math.max(0, config.pick.min - selected.length);
  const jogos = jogosEquivalentes(config, selected, trevos);
  const preco = precoEmCentavos(config, selected, trevos);
  const valido = jogos > 0;
  const limite = selected.length >= config.pick.max && config.pick.max > config.pick.min;

  const status = ((): { texto: string; ok: boolean } => {
    if (selected.length === 0)
      return { texto: 'Toque nas dezenas do volante para montar o jogo.', ok: false };
    if (faltam > 0)
      return {
        texto: `Marque mais ${faltam} ${faltam === 1 ? 'dezena' : 'dezenas'} para um jogo válido.`,
        ok: false,
      };
    if (limite)
      return { texto: `Jogo válido. Limite de ${config.pick.max} dezenas atingido.`, ok: true };
    return { texto: 'Jogo válido. Pronto para conferir.', ok: true };
  })();

  return (
    <aside
      aria-label="Seu jogo"
      aria-live="polite"
      aria-atomic="true"
      className={`volante-theme theme-${config.theme.token} h-fit rounded-2xl border border-border bg-surface p-4`}
    >
      <h2 className="text-xl font-extrabold tracking-tight">Seu jogo · {config.name}</h2>

      <div className="mt-3 flex min-h-9 flex-wrap gap-1.5" aria-label="Dezenas marcadas">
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

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl bg-accent-soft p-2.5">
          <small className="block text-xs text-text">Dezenas marcadas</small>
          <b className="text-xl font-extrabold tabular-nums">{selected.length}</b>
        </div>
        <div className="min-w-0 rounded-xl bg-accent-soft p-2.5">
          <small className="block text-xs text-text">Valor da aposta</small>
          <b className="text-xl font-extrabold tabular-nums">
            {valido ? formatBRLFromCents(preco) : '—'}
          </b>
        </div>
      </div>

      <p
        className={[
          'mt-3 rounded-xl p-2.5 text-sm',
          status.ok ? 'bg-accent-soft text-text' : 'border border-border text-text-muted',
        ].join(' ')}
      >
        {status.texto}
      </p>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={onSurpresinha}
          disabled={selected.length >= config.pick.max}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-border bg-surface px-3 text-sm font-semibold text-text hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          Surpresinha
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={selected.length === 0}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-border bg-surface px-3 text-sm font-semibold text-text hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          Limpar
        </button>
      </div>
      <button
        type="button"
        disabled={!valido}
        title="Conferência disponível quando as regras da modalidade forem habilitadas (N2/N4)."
        className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl border-[1.5px] border-accent bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Conferir com o resultado
      </button>

      <p className="mt-3 text-xs leading-snug text-text-muted">
        Conforme a tabela da CAIXA verificada em {config.price.validFrom} (
        <a
          href={config.price.sourceUrl}
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          fonte
        </a>
        ). Os valores podem mudar; <strong>vale o preço cobrado pela CAIXA</strong>. A aposta é
        processada 100% no navegador e nunca é enviada nem armazenada. Fonte dos resultados:
        Loterias CAIXA.
      </p>
    </aside>
  );
}
