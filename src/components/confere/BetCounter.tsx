import { combinations } from '@/lotteries/core/combinatorics';
import { formatInt } from '@/components/lottery/format';

export interface BetCounterProps {
  currentCount: number;
  /** Mínimo de dezenas por jogo simples (Mega-Sena: 6). */
  minAllowed?: number;
  /** Máximo de dezenas por aposta (Mega-Sena: 20). */
  maxAllowed?: number;
  /**
   * Dezenas por jogo simples usado no cálculo C(n, k) (Mega-Sena: 6).
   * Opcional para não amarrar o componente a uma modalidade.
   */
  gameSize?: number;
}

/**
 * Contador de dezenas da aposta (docs/10 §3.3). Puro e server-safe; em Fase C
 * vive dentro do conferidor client e atualiza em aria-live.
 * Estados:
 * - abaixo do mínimo: aviso neutro "Selecione mais N dezenas…";
 * - dentro da faixa: badge de sucesso com jogos simples equivalentes C(n, k)
 *   (ex.: 7 dezenas = 7 jogos; 10 dezenas = 210 jogos);
 * - limite atingido: aviso "Limite máximo de 20 dezenas atingido…".
 */
export function BetCounter({
  currentCount,
  minAllowed = 6,
  maxAllowed = 20,
  gameSize = 6,
}: BetCounterProps) {
  if (currentCount > maxAllowed) {
    return (
      <p role="status" className="text-sm font-medium text-danger">
        Quantidade acima do limite de {maxAllowed} dezenas.
      </p>
    );
  }

  if (currentCount < minAllowed) {
    const faltam = minAllowed - currentCount;
    return (
      <p role="status" className="text-sm text-text-muted">
        Selecione mais {faltam} {faltam === 1 ? 'dezena' : 'dezenas'} para completar um jogo simples
        ({currentCount} de {minAllowed} a {maxAllowed} dezenas).
      </p>
    );
  }

  const jogos = combinations(currentCount, gameSize);
  const jogosFormatados = formatInt(jogos);

  if (currentCount === maxAllowed) {
    return (
      <div role="status" className="space-y-1 text-sm">
        <p className="font-medium text-warning">Limite máximo de {maxAllowed} dezenas atingido.</p>
        <p className="text-text-muted">
          {currentCount} dezenas = {jogosFormatados} jogos simples equivalentes.
        </p>
      </div>
    );
  }

  return (
    <div role="status" className="space-y-1 text-sm">
      <p>
        <span className="font-semibold text-success">Aposta válida:</span>{' '}
        <span className="text-text-muted">
          {currentCount} dezenas = {jogosFormatados}{' '}
          {jogos === 1 ? 'jogo simples equivalente.' : 'jogos simples equivalentes.'}
        </span>
      </p>
    </div>
  );
}
