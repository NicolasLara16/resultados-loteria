'use client';

import { useRef, useState } from 'react';

import { vizinhoGrade } from '@/components/confere/selecao';
import { VolanteCell } from './VolanteCell';
import { dezenasDoVolante, type VolanteScaffoldConfig } from './config';

export interface VolanteGridProps {
  config: VolanteScaffoldConfig;
  selected: readonly number[];
  disabled?: boolean;
  onToggle: (n: number) => void;
}

/**
 * Grade do volante de papel (protótipo .board + docs/11 §3.1/§8.1 + B6):
 * colunas por modalidade (5–10) via grid-template-columns inline, células
 * aspect-square (bolas grandes), roving tabindex e setas com salto de
 * ±colunas. No limite, cliques ignorados são anunciados em aria-live.
 */
export function VolanteGrid({ config, selected, disabled = false, onToggle }: VolanteGridProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const dezenas = dezenasDoVolante(config.universe);
  const cols = config.grid.cols;
  const limitReached = selected.length >= config.pick.max;

  function handleKeyDown(event: React.KeyboardEvent, indice: number) {
    if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      event.preventDefault();
      const destino = vizinhoGrade(indice, event.key, cols, dezenas.length);
      refs.current[destino]?.focus();
    }
  }

  function alternar(n: number) {
    setAviso(null);
    if (limitReached && !selected.includes(n)) {
      setAviso(`Limite máximo de ${config.pick.max} dezenas atingido.`);
      return;
    }
    onToggle(n);
  }

  return (
    <div
      role="group"
      aria-label={`Volante de apostas da ${config.name}`}
      className={`volante-theme theme-${config.theme.token} volante-grid-${cols} grid gap-[3px] sm:gap-1.5 ${disabled ? 'opacity-60' : ''}`}
    >
      {dezenas.map((n, i) => (
        <VolanteCell
          key={n}
          number={n}
          marked={selected.includes(n)}
          disabled={disabled}
          limitReached={limitReached}
          onToggle={alternar}
          tabIndex={i === 0 ? 0 : -1}
          onKeyDown={(e) => handleKeyDown(e, i)}
          registerRef={(el) => {
            refs.current[i] = el;
          }}
        />
      ))}
      <p aria-live="polite" className="sr-only">
        {aviso}
      </p>
    </div>
  );
}
