'use client';

/**
 * Célula circular do volante realista (docs/referencia/volante-prototipo.html
 * .cell + docs/11 §2.1 + parecer B6):
 * - aspect-square preenchendo a coluna da grade (bolas grandes como no
 *   protótipo: ~34px no mobile 10-col, ~60px no desktop);
 * - role="checkbox" + aria-checked (estado NÃO vai no aria-label);
 * - marcada: preenchimento na cor da modalidade + indicador não cromático
 *   (anel e peso do dígito) — WCAG 1.4.1/1.4.11;
 * - limite atingido: não marcadas usam aria-disabled (o clique é ignorado
 *   com mensagem em aria-live), preservando o roving tabindex;
 * - 2.5.8 AA: célula ≥24px garantida pelo min-height.
 */
export function VolanteCell({
  number,
  marked,
  hit = false,
  disabled = false,
  limitReached = false,
  onToggle,
  tabIndex,
  onKeyDown,
  registerRef,
}: {
  number: number;
  marked: boolean;
  /** Acerto do concurso (docs/10 §3.6): estilo hit por cima do marcado. */
  hit?: boolean;
  disabled?: boolean;
  /** Limite de dezenas atingido: não marcadas ficam aria-disabled (B6). */
  limitReached?: boolean;
  onToggle: (n: number) => void;
  tabIndex: 0 | -1;
  onKeyDown: (event: React.KeyboardEvent) => void;
  registerRef: (el: HTMLButtonElement | null) => void;
}) {
  const ariaDesabilitada = !disabled && !marked && limitReached;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={marked}
      // docs/11 §8.2: na Lotomania o rótulo do 00 é "Dezena 00" (evita a
      // confusão auditiva com o número 100); nas demais, cardinal natural.
      aria-label={number === 0 ? 'Dezena 00' : `Dezena ${number}`}
      aria-disabled={ariaDesabilitada || undefined}
      disabled={disabled}
      tabIndex={tabIndex}
      ref={registerRef}
      onKeyDown={onKeyDown}
      className={[
        'grid aspect-square w-full place-items-center rounded-full border-[1.5px]',
        // docs/15 §8.2: 10 colunas em 360px — circular >= 25px sem overflow;
        // a altura maior (36px) fica só no desktop (sm:).
        'min-h-6 text-xs font-bold tabular-nums transition-transform md:min-h-9 md:text-[0.85rem]',
        // MV2-07 (docs/19 §6.4): resposta tátil imediata — zero delay de
        // double-tap zoom e sem seleção de texto acidental no toque.
        'touch-manipulation select-none active:scale-95',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        hit
          ? 'scale-105 border-success bg-success font-black text-on-success ring-2 ring-success ring-offset-1 ring-offset-paper'
          : marked
            ? // Parecer adm-design (BAIXO): o foco da CÉLULA MARCADA usa o aro
              // na cor da modalidade (ring-accent) — o verde (ring-focus) é o
              // anel do estado hit e não deve colorir a marcação comum.
              'scale-105 border-accent bg-accent font-black text-accent-ink ring-2 ring-accent ring-offset-1 ring-offset-paper'
            : 'border-paper-line bg-surface text-text group-hover:border-accent group-hover:bg-surface-muted',
        disabled ? 'cursor-not-allowed opacity-35' : '',
      ].join(' ')}
      onClick={() => {
        if (ariaDesabilitada) return; // limite: clique ignorado (anúncio no grid)
        onToggle(number);
      }}
    >
      {String(number).padStart(2, '0')}
    </button>
  );
}
