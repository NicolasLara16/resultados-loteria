import type { UnavailableReason } from '@/data/types';

export interface UnavailableNoticeProps {
  reason: UnavailableReason;
}

const MOTIVOS: Record<UnavailableReason, string> = {
  'snapshot-missing': 'Nenhum resultado foi publicado ainda por este portal.',
  integrity: 'O snapshot disponível falhou na verificação de integridade e não será exibido.',
  io: 'Falha temporária de leitura do armazenamento de resultados.',
};

/**
 * Estado `unavailable` (docs/10 §4): página 200 com noindex (via metadata),
 * SEM bolas nem números (P2 — nunca dado fictício) e mensagem de tentar
 * novamente mais tarde.
 */
export function UnavailableNotice({ reason }: UnavailableNoticeProps) {
  return (
    <section
      role="status"
      aria-label="Resultados indisponíveis temporariamente"
      className="rounded-card border border-border bg-surface p-6 text-center"
    >
      <h2 className="text-lg font-semibold">Resultados indisponíveis temporariamente</h2>
      <p className="mx-auto mt-2 max-w-prose text-sm text-text-muted">{MOTIVOS[reason]}</p>
      <p className="mx-auto mt-2 max-w-prose text-sm text-text-muted">
        Por segurança, este portal nunca exibe um resultado sem verificação de integridade. Tente
        novamente mais tarde ou consulte o canal oficial da CAIXA.
      </p>
    </section>
  );
}
