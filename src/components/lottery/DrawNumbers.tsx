import { Ball } from './Ball';

export interface DrawNumbersProps {
  numbers: number[];
  size?: 'sm' | 'md' | 'lg';
  /** Ordem física do sorteio (opcional; exibe marcador de extração). */
  drawOrder?: number[];
  /** Sufixo do token de cor da modalidade (docs/15 §8.4 item 2). */
  themeToken?: string;
}

/**
 * Lista de dezenas sorteadas (docs/02 §4.4): Bolas em linha com espaçamento
 * de 8px. Dezenas em ordem crescente por padrão.
 */
export function DrawNumbers({
  numbers,
  size = 'md',
  drawOrder,
  themeToken = 'mega-sena',
}: DrawNumbersProps) {
  return (
    <ul className="flex flex-wrap items-center gap-2" aria-label="Dezenas sorteadas">
      {numbers.map((n) => (
        <li key={n}>
          <Ball
            number={n}
            size={size}
            themeToken={themeToken}
            orderIndex={drawOrder ? drawOrder.indexOf(n) + 1 : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
