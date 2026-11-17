import type { IngestStatus } from '@/data/ingest/status';

import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { formatDataHoraCurtaBRT, formatDateTimeBRT } from './format';

/**
 * Indicador de atualização das páginas de dados (docs/17 §3.2 + docs/19 §1.3 +
 * docs/18 §7.4, Etapa 0 da correção de atualização de resultados).
 *
 * - SERVER component: zero script, zero telemetria (D21); `role="status"`.
 * - O carimbo vem do `status.json` (`lastSuccessAt`) — e, sem status, do
 *   SNAPSHOT (`snapshot.checkedAt` / `source.fetchedAt`) — NUNCA do relógio
 *   do request (docs/18 §7.4: o HTML é cacheado no ISR/CDN e o carimbo tem de
 *   descrever o dado que a página contém, não a visita). Sem tempo relativo
 *   calculado no servidor ("há 5 min" congelaria no cache).
 * - Selos oficiais (docs/19 §1.3): Em dia · Aguardando o resultado do
 *   concurso N · Fonte indisponível — exibindo o último resultado válido ·
 *   Sem dados ainda. Texto simples, sem detalhes técnicos (sem URL, sem
 *   errorClass, sem circuito).
 * - A falha de UMA modalidade não afeta as outras: quem chama lê
 *   `getStatus(lottery)` por modalidade (leitura tolerante que nunca lança).
 */

export interface SeloEstado {
  texto: string;
  tone: BadgeTone;
  /** true → o StaleBanner da página entra em modo `contexto` (não duplica). */
  fonteIndisponivel: boolean;
}

export interface EntradaIndicador {
  /** Status da ingestão (`DrawService.getStatus`); `null`/`undefined` = sem status. */
  status?: IngestStatus | null;
  /** Estado do dado (DataState da página). */
  dataState: 'ok' | 'stale' | 'not-found' | 'unavailable';
  /** Motivo do `stale`/`unavailable` (docs/09 §2.2). */
  reason?: string | null;
  /** Concurso esperado (DataState stale) ou null. */
  expectedContest?: number | null;
}

export interface IndicadorResolvido {
  selo: SeloEstado | null;
  /** ISO do carimbo a exibir (`<time dateTime>`); null = sem carimbo. */
  carimbo: string | null;
}

const SELO_EM_DIA: SeloEstado = {
  texto: 'Em dia',
  tone: 'success',
  fonteIndisponivel: false,
};

function seloAguardando(concurso: number | null): SeloEstado {
  return {
    texto:
      concurso === null
        ? 'Aguardando o resultado do próximo concurso'
        : `Aguardando o resultado do concurso ${concurso}`,
    tone: 'accent',
    fonteIndisponivel: false,
  };
}

const SELO_FONTE_INDISPONIVEL: SeloEstado = {
  texto: 'Fonte indisponível — exibindo o último resultado válido',
  tone: 'warning',
  fonteIndisponivel: true,
};

const SELO_SEM_DADOS: SeloEstado = {
  texto: 'Sem dados ainda',
  tone: 'neutral',
  fonteIndisponivel: false,
};

/**
 * Resolução PURA do selo e do carimbo (testável sem DOM; matriz do docs/19
 * §1.3 item 2):
 * 1. `unavailable` → "Sem dados ainda"; carimbo = `lastAttemptAt` (se houver).
 * 2. `health: failing/blocked` (status real do worker) → "Fonte indisponível";
 *    carimbo = último SUCESSO real (`lastSuccessAt`).
 * 3. `stale` por integridade (`integrity-last-good`) → "Fonte indisponível".
 * 4. `stale` por data (`ingest-overdue`) OU janela aberta (`phase: 'window'`
 *    com dado ok) → "Aguardando o resultado do concurso N".
 * 5. Resto → "Em dia"; carimbo = `lastSuccessAt` ?? fallback do snapshot.
 * Um selo ruim NUNCA vira dado inventado: sem status e sem carimbo, só o selo.
 */
export function resolverIndicador({
  status,
  dataState,
  reason,
  expectedContest,
}: EntradaIndicador): IndicadorResolvido {
  if (dataState === 'unavailable') {
    return {
      selo: SELO_SEM_DADOS,
      carimbo: status?.lastAttemptAt ?? null,
    };
  }
  if (
    status !== null &&
    status !== undefined &&
    (status.health === 'failing' || status.health === 'blocked')
  ) {
    return {
      selo: SELO_FONTE_INDISPONIVEL,
      carimbo: status.lastSuccessAt ?? status.lastAttemptAt ?? null,
    };
  }
  if (dataState === 'stale' && reason === 'integrity-last-good') {
    return {
      selo: SELO_FONTE_INDISPONIVEL,
      carimbo: status?.lastSuccessAt ?? null,
    };
  }
  if ((dataState === 'stale' && reason === 'ingest-overdue') || status?.phase === 'window') {
    const concurso =
      expectedContest !== undefined && expectedContest !== null
        ? expectedContest
        : status?.lastContest !== null && status?.lastContest !== undefined
          ? status.lastContest + 1
          : null;
    return {
      selo: seloAguardando(concurso),
      carimbo: status?.lastSuccessAt ?? null,
    };
  }
  return { selo: SELO_EM_DIA, carimbo: status?.lastSuccessAt ?? null };
}

export interface UpdateStatusProps extends EntradaIndicador {
  /**
   * Carimbo de fallback (SNAPSHOT) usado quando não há `status.json`:
   * `snapshot.checkedAt` ou `draw.source.fetchedAt` — nunca o relógio.
   */
  carimboFallback?: string | null;
  /** Versão compacta dos cards da Home (docs/19 §1.3 item 1). */
  compact?: boolean;
  /** Token de cor da modalidade (Home; selo "Aguardando" usa o accent dela). */
  themeToken?: string;
}

/**
 * Linha de frescor + selo de estado (docs/19 §1.3). Server-safe: sem
 * 'use client', sem script, sem telemetria; `role="status"` e altura mínima
 * reservada (`min-h-7`) para não gerar reflow.
 */
export function UpdateStatus({
  status,
  dataState,
  reason,
  expectedContest,
  carimboFallback = null,
  compact = false,
  themeToken = 'mega-sena',
}: UpdateStatusProps) {
  const { selo, carimbo } = resolverIndicador({ status, dataState, reason, expectedContest });
  // Sem dados NUNCA mostra carimbo do snapshot (não há dado exibido); nos
  // demais estados, o fallback do SNAPSHOT cobre a ausência de status.json.
  const carimboExibido = dataState === 'unavailable' ? carimbo : (carimbo ?? carimboFallback);
  if (!selo && !carimboExibido) return null;
  return (
    <p
      role="status"
      className={
        compact
          ? 'flex min-h-7 flex-wrap items-center gap-1.5 text-xs text-text-muted'
          : 'flex min-h-7 flex-wrap items-center gap-2 text-xs text-text-muted sm:text-sm'
      }
    >
      {selo && (
        <Badge tone={selo.tone} themeToken={themeToken}>
          {selo.texto}
        </Badge>
      )}
      {carimboExibido && (
        <span>
          Atualizado em{' '}
          <time dateTime={carimboExibido}>
            {compact ? formatDataHoraCurtaBRT(carimboExibido) : formatDateTimeBRT(carimboExibido)}
          </time>
          {!compact && ' (horário de Brasília)'}
        </span>
      )}
    </p>
  );
}
