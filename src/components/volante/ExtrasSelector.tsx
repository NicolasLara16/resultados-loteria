'use client';

import type { VolanteExtraConfig } from './config';

export interface ExtrasSelectorProps {
  extra: VolanteExtraConfig;
  /** Ids/valores já escolhidos (trevos e mês são ids 1..N; time SEM lista). */
  selectedIds: readonly number[];
  /** Rótulos por id; para 'time' o N4 entregará teams.ts (nunca inventado). */
  labels: (id: number) => string;
  disabled?: boolean;
  onToggle: (id: number) => void;
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

/**
 * Seletor modular de extras (docs/11 §3.1): Trevos da Sorte (1–6, 2 a 6
 * marcados), Mês de Sorte (12 pílulas) e Time do Coração. Para 'time', a
 * lista oficial (teams.ts, F7/P15) é obrigatória e AINDA NÃO EXISTE — sem
 * lista, o componente não renderiza opções (nada é inventado).
 */
export function ExtrasSelector({
  extra,
  selectedIds,
  labels,
  disabled = false,
  onToggle,
}: ExtrasSelectorProps) {
  if (extra.kind === 'time') {
    // F7/P15: sem a lista oficial dos 80 times, nada é renderizado.
    return (
      <p className="text-xs text-text-muted" role="status">
        {extra.label}: disponível quando a lista oficial for publicada pelo domínio.
      </p>
    );
  }

  const total = extra.universe.max - extra.universe.min + 1;
  const limite = selectedIds.length >= extra.max;
  const opcoes = Array.from({ length: total }, (_, i) => extra.universe.min + i);

  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">
        {extra.label}{' '}
        <span className="font-normal text-text-muted">
          ({extra.min === extra.max ? `${extra.min}` : `${extra.min} a ${extra.max}`} selecionado
          {extra.min > 1 || extra.max > 1 ? 's' : ''})
        </span>
      </legend>
      <div
        role="group"
        aria-label={`Selecione ${extra.min} a ${extra.max} ${extra.label}`}
        className="mt-2 flex flex-wrap gap-2"
      >
        {opcoes.map((id) => {
          const marcado = selectedIds.includes(id);
          // UX-4 (MV2-07): limite por aria-disabled — NUNCA o atributo
          // `disabled` (que expulsaria a célula da navegação por teclado).
          const inativo = disabled || (!marcado && limite);
          return (
            <button
              key={id}
              type="button"
              role="checkbox"
              aria-checked={marcado}
              aria-label={`${extra.label} ${labels(id)}${marcado ? ', marcado' : ''}`}
              aria-disabled={inativo || undefined}
              onClick={() => {
                if (inativo) return; // limite: clique ignorado (docs/11 §8.2)
                onToggle(id);
              }}
              className={[
                'inline-flex min-h-11 items-center justify-center rounded-full border px-4 text-sm font-semibold tabular-nums',
                // MV2-07: resposta tátil imediata (UX-7/UX-5).
                'touch-manipulation select-none active:scale-95',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                marcado
                  ? 'border-transparent bg-accent text-accent-ink shadow-sm'
                  : 'border-border bg-surface text-text hover:bg-surface-muted',
                inativo ? 'cursor-not-allowed opacity-60' : '',
              ].join(' ')}
            >
              {extra.kind === 'mes'
                ? `${MESES[id - 1]} (${String(id).padStart(2, '0')})`
                : labels(id)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
