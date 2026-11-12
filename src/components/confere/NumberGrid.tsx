'use client';

import { useEffect, useRef } from 'react';

import { vizinhoGrade } from './selecao';

export interface NumberGridProps {
  /** Total de dezenas do volante (60 para Mega-Sena — docs/10 §3.2). */
  totalNumbers?: number;
  /** Universo de dezenas (min..max; Mega-Sena 1..60). */
  universe: { min: number; max: number };
  /** Dezenas atualmente marcadas pelo usuário. */
  selectedNumbers: readonly number[];
  /** Dezenas sorteadas do concurso ativo (destaque de acerto). */
  drawnNumbers?: readonly number[];
  /** Alterna uma dezena (callback do BetBoard). */
  onToggleNumber: (n: number) => void;
  disabled?: boolean;
}

const COLUNAS_MOBILE = 6; // 320px: 6 colunas × 10 linhas (docs/02 §3.2)
const COLUNAS_DESKTOP = 10; // >= 480px: 10 colunas × 6 linhas

/**
 * Volante interativo de dezenas (docs/10 §3.2/§5.1). 'use client'.
 * - botões com role="checkbox" e aria-checked (padrão do docs/10 §5.1);
 * - alvos de toque ≥ 44px (WCAG 2.5.8);
 * - teclado: setas movem o foco (roving tabindex), Home/End nas bordas;
 * - acertos recebem o estilo `hit` da Ball (docs/10 §3.6).
 */
export function NumberGrid({
  totalNumbers = 60,
  universe,
  selectedNumbers,
  drawnNumbers,
  onToggleNumber,
  disabled = false,
}: NumberGridProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const colunasRef = useRef(COLUNAS_MOBILE);

  // Colunas visuais por breakpoint (docs/02 §3.2) para as setas do teclado.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 480px)');
    const atualizar = () => {
      colunasRef.current = mq.matches ? COLUNAS_DESKTOP : COLUNAS_MOBILE;
    };
    atualizar();
    mq.addEventListener('change', atualizar);
    return () => mq.removeEventListener('change', atualizar);
  }, []);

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
      const destino = vizinhoGrade(indice, event.key, colunasRef.current, totalNumbers);
      refs.current[destino]?.focus();
    }
  }

  const dezenas = Array.from({ length: totalNumbers }, (_, i) => universe.min + i);

  return (
    <div
      role="group"
      aria-label={`Volante de dezenas da modalidade de ${universe.min} a ${universe.max}`}
      className={`grid grid-cols-6 gap-2 sm:grid-cols-10 ${disabled ? 'opacity-60' : ''}`}
    >
      {dezenas.map((n, i) => {
        const marcada = selectedNumbers.includes(n);
        const acertou = drawnNumbers?.includes(n) ?? false;
        return (
          <button
            key={n}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="checkbox"
            aria-checked={marcada}
            aria-label={`Dezena ${n}${marcada ? ', marcada' : ''}`}
            disabled={disabled}
            tabIndex={i === 0 ? 0 : -1}
            onClick={() => onToggleNumber(n)}
            onKeyDown={(e) => handleKeyDown(e, i)}
            className={[
              // alvo 44px + gap 8px (WCAG 2.5.8, docs/02 §5.1)
              'inline-flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold tabular-nums',
              'border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
              acertou
                ? 'border-transparent bg-success text-on-success ring-2 ring-success'
                : marcada
                  ? 'border-transparent bg-action text-on-action shadow-sm'
                  : 'border-border bg-surface text-text hover:bg-surface-muted',
            ].join(' ')}
          >
            {String(n).padStart(2, '0')}
          </button>
        );
      })}
    </div>
  );
}
