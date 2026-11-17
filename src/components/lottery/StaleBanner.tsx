import { formatDateBR } from './format';

export interface StaleBannerProps {
  reason: 'ingest-overdue' | 'integrity-last-good';
  /** Data do último resultado válido, `YYYY-MM-DD` (P7: sem Date). */
  drawDate: string;
  /** Concurso esperado (nextContest), se houver. */
  expectedContest: number | null;
  /**
   * Não-duplicação com o UpdateStatus (docs/19 §1.3 matriz, item 2):
   * - `completo` (default): aviso datado completo (D10) — usado quando o
   *   UpdateStatus NÃO já diz a mesma coisa (ex.: selo "Aguardando o
   *   resultado do concurso N", frase diferente);
   * - `contexto`: quando o selo do UpdateStatus já anuncia a causa
   *   ("Fonte indisponível — exibindo o último resultado válido"), o
   *   StaleBanner mostra APENAS o contexto complementar do concurso exibido,
   *   sem repetir "Fonte indisponível" nem "Atualização pendente".
   */
  modo?: 'completo' | 'contexto';
  /** Concurso exibido (para o modo `contexto`). */
  ultimoContest?: number | null;
}

/**
 * Faixa de aviso datado para o estado `stale` (docs/10 §4, D10): o site segue
 * indexável com dado real datado; nunca exibe resultado como se fosse atual.
 * Com o UpdateStatus (docs/17 §3.2), o modo `contexto` evita frase duplicada.
 */
export function StaleBanner({
  reason,
  drawDate,
  expectedContest,
  modo = 'completo',
  ultimoContest = null,
}: StaleBannerProps) {
  if (modo === 'contexto') {
    // docs/19 §1.3 linha 3 + MV2-11: só o contexto complementar, SEM
    // parêntese órfão quando o concurso não vem.
    const contexto =
      ultimoContest !== null
        ? `Último concurso salvo: ${ultimoContest} (${formatDateBR(drawDate)}).`
        : `Último resultado de ${formatDateBR(drawDate)}.`;
    return (
      <div
        role="status"
        className="rounded-card border border-warning bg-warning/10 p-3 text-sm text-warning"
      >
        <p>{contexto} Confirme sempre no canal oficial da CAIXA antes de descartar bilhetes.</p>
      </div>
    );
  }
  const motivo =
    reason === 'integrity-last-good'
      ? 'Falha temporária na verificação com a fonte — exibindo o último resultado confirmado.'
      : 'A atualização aguarda o resultado oficial da CAIXA.';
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
