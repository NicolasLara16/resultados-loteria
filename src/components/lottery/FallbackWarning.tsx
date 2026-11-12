import { formatDateBR } from './format';

export interface FallbackSource {
  kind: 'caixa-oficial' | 'fallback-comunitario' | 'xlsx-oficial';
  url: string;
  /** ISO `YYYY-MM-DD` ou timestamp ISO completo (exibido como data pt-BR). */
  fetchedAt: string;
  verifiedOfficial: boolean;
  sha256?: string;
}

export interface FallbackWarningProps {
  source: FallbackSource;
}

const ROTULOS: Record<FallbackSource['kind'], string> = {
  'caixa-oficial': 'Fonte oficial: CAIXA',
  'xlsx-oficial': 'Fonte oficial: XLSX da CAIXA',
  'fallback-comunitario': 'Espelho comunitário',
};

/**
 * Selo de procedência do dado (docs/10 §3.7, decisão D11).
 * Critério de exibição: só renderiza quando `verifiedOfficial === false`
 * (espelho comunitário pendente de confirmação oficial). Fontes oficiais
 * não exibem o banner.
 */
export function FallbackWarning({ source }: FallbackWarningProps) {
  if (source.verifiedOfficial) return null;

  return (
    <aside
      role="status"
      className="rounded-card border border-warning bg-warning/10 p-3 text-sm text-warning"
    >
      <p className="font-semibold">
        ⚠️ {ROTULOS[source.kind]}: confirmação oficial pendente pela CAIXA.
      </p>
      <p className="mt-1">
        Coletado em: {formatDateBR(source.fetchedAt)} ·{' '}
        <a
          href={source.url}
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:brightness-110"
        >
          origem do dado
        </a>
      </p>
      {source.sha256 && (
        <p className="mt-1 break-all font-mono text-xs opacity-80">SHA-256: {source.sha256}</p>
      )}
    </aside>
  );
}
