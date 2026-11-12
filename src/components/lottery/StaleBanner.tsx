import { formatDateBR } from './format';

export interface StaleBannerProps {
  reason: 'ingest-overdue' | 'integrity-last-good';
  /** Data do último resultado válido, `YYYY-MM-DD` (P7: sem Date). */
  drawDate: string;
  /** Concurso esperado (nextContest), se houver. */
  expectedContest: number | null;
}

/**
 * Faixa de aviso datado para o estado `stale` (docs/10 §4, D10): o site segue
 * indexável com dado real datado; nunca exibe resultado como se fosse atual.
 */
export function StaleBanner({ reason, drawDate, expectedContest }: StaleBannerProps) {
  const motivo =
    reason === 'integrity-last-good'
      ? 'Falha temporária de verificação — exibindo o último snapshot íntegro.'
      : 'A atualização aguarda a ingestão oficial.';
  return (
    <div
      role="status"
      className="rounded-card border border-warning bg-warning/10 p-3 text-sm text-warning"
    >
      <p className="font-semibold">
        Atualização pendente — último resultado de {formatDateBR(drawDate)}.
      </p>
      <p className="mt-1">
        {motivo}
        {expectedContest !== null && ` Concurso esperado: ${expectedContest}.`} Confirme também no
        canal oficial da CAIXA.
      </p>
    </div>
  );
}
