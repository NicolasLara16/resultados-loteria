'use client';

import { useRef, useState } from 'react';

import { vizinhoGrade } from '@/components/confere/selecao';
import { dezenasDoVolante } from '@/components/volante/config';
import { VolanteCell } from '@/components/volante/VolanteCell';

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
  /** Limite atingido: não marcadas ficam aria-disabled (parecer B6). */
  limitReached?: boolean;
  /** Colunas da grade (docs/11 §7: 10 colunas mesmo no mobile). */
  cols?: number;
  /** Sufixo do token de cor da modalidade (docs/15 §8.1: nunca hardcode). */
  themeToken?: string;
}

/**
 * Volante de dezenas da Fase C (docs/10 §3.2/§5.1) com o VISUAL do volante
 * realista (protótipo .board/.cell + docs/11 §7): células aspect-square,
 * roving tabindex (§8.1), setas com salto de ±colunas, acertos com o estilo
 * hit (docs/10 §3.6) e limite por aria-disabled + aria-live (B6).
 */
export function NumberGrid({
  totalNumbers = 60,
  universe,
  selectedNumbers,
  drawnNumbers,
  onToggleNumber,
  disabled = false,
  limitReached = false,
  cols = 10,
  themeToken = 'mega-sena',
}: NumberGridProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);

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
      const destino = vizinhoGrade(indice, event.key, cols, totalNumbers);
      refs.current[destino]?.focus();
    }
  }

  function alternar(n: number) {
    setAviso(null);
    if (limitReached && !selectedNumbers.includes(n)) {
      setAviso(`Limite máximo de dezenas atingido. Consulte o painel do seu jogo.`);
      return;
    }
    onToggleNumber(n);
  }

  // Ordem VISUAL do bilhete (docs/11 §3.1/§7): 1..max e, na Lotomania
  // (universe.min === 0), o "00" fecha a cartela. Regras continuam em 0..99
  // (D13) — a posição do 00 é apresentação (D42, dezenasDoVolante).
  const dezenas = dezenasDoVolante(universe);

  return (
    <div
      role="group"
      aria-label={`Volante de dezenas de ${universe.min} a ${universe.max}`}
      className={[
        `volante-theme theme-${themeToken} volante-grid-${cols} group grid gap-[3px] sm:gap-1.5`,
        // docs/15 §8.3 (parecer adm-design): a grade de 5 colunas (Lotofácil,
        // futura Dupla/+Milionária) é LIMITADA no desktop — sem o max-w os
        // círculos chegam a ~118px. 26rem → células de ~78px (spec: ~72–78px).
        // Grades de 10 colunas (Mega/Quina) não precisam do limite.
        cols <= 5 ? 'mx-auto max-w-[26rem]' : '',
        disabled ? 'opacity-60' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {dezenas.map((n, i) => (
        <VolanteCell
          key={n}
          number={n}
          marked={selectedNumbers.includes(n)}
          hit={drawnNumbers?.includes(n) ?? false}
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
