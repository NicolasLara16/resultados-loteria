import { padDezena } from './format';

export interface BallProps {
  /** Número da dezena (inteiro; a UI faz o padStart(2, '0') — D13). */
  number: number;
  /** Variação de tamanho (docs/02 §4.4 / docs/10 §3.1). */
  size?: 'sm' | 'md' | 'lg';
  /** Identificador canônico da loteria (legado; use `themeToken`). */
  lottery?: 'megasena';
  /** Sufixo do token de cor da modalidade (docs/15 §8.4: `volante-theme
   * theme-${themeToken}`) — NUNCA um slug fixo na UI genérica. */
  themeToken?: string;
  /** Destaca a bola como acerto da aposta (docs/10 §3.1). */
  hit?: boolean;
  /** Ordem física de extração do globo (opcional; exibida como marcador). */
  orderIndex?: number;
  className?: string;
}

const SIZES: Record<NonNullable<BallProps['size']>, string> = {
  sm: 'h-7 w-7 text-[12px]',
  md: 'h-9 w-9 text-sm',
  lg: 'h-12 w-12 text-base',
};

/**
 * Bola de dezena estática (docs/10 §3.1). Server-safe, puro.
 * A11y: aria-label com o número cardinal natural ("Dezena 6"), nunca o texto
 * "06" — leitores de tela leem o número, não "zero seis" (docs/02 §5).
 */
export function Ball({
  number,
  size = 'md',
  lottery = 'megasena',
  themeToken = 'mega-sena',
  hit = false,
  orderIndex,
  className = '',
}: BallProps) {
  void lottery; // legado: a identidade por modalidade é `themeToken`
  const classes = [
    'relative inline-flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums',
    // O par accent/accent-ink vem do .theme-<slug> (docs/15 §8.4 item 2):
    // nenhuma bola fica presa ao verde da Mega-Sena nas páginas genéricas.
    `volante-theme theme-${themeToken}`,
    SIZES[size],
    hit
      ? 'animate-pulse-once bg-success text-on-success ring-2 ring-success ring-offset-2 ring-offset-bg'
      : 'bg-accent text-accent-ink',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      role="img"
      // Parecer adm-design (BAIXA, PR da Lotomania): o 00 é exibido como
      // "Dezena 00" (padrão do docs/11 §8.2, evita a confusão auditiva com o
      // número 100); nas demais modalidades o número cardinal natural.
      aria-label={`Dezena ${number === 0 ? '00' : number}${hit ? ', acerto da aposta' : ''}`}
    >
      {padDezena(number)}
      {orderIndex !== undefined && (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-border bg-surface px-0.5 text-[10px] font-semibold leading-none text-text-muted"
        >
          {orderIndex}
        </span>
      )}
    </span>
  );
}
