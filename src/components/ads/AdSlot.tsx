import type { AdSlotProps } from './types';
import { dimensoesDe } from './types';

/**
 * `AdSlot` INATIVO (Etapa 5A; docs/19 §3.3/§8.2, D66).
 *
 * Componente de SERVIDOR (sem `'use client'`, sem estado, sem script):
 * - `adsEnabled === false` (Fase 04 inteira) → `null` — NENHUM nó no HTML,
 *   zero bytes de JS, zero terceiros (D66/D21);
 * - `adsEnabled && campaign === null && emptyBehavior === 'omit'` → `null`
 *   (decisão 100% no servidor antes do primeiro byte — CLS = 0);
 * - `emptyBehavior === 'placeholder'` → contêiner reservado COM as dimensões
 *   exatas do formato desde o SSR (`contain: layout size`,
 *   `overflow-hidden`) — a caixa jamais encolhe ou cresce após o paint;
 * - `debugLayoutPreview` (restrito a ambiente de teste, revisão do
 *   adm-design) → caixa pontilhada com as dimensões reservadas.
 *
 * Nunca importa `next/script` nem qualquer terceiro (D21).
 */
export function AdSlot({
  quotaId,
  placement,
  campaign,
  adsEnabled,
  emptyBehavior = 'omit',
  debugLayoutPreview = false,
}: AdSlotProps) {
  if (!adsEnabled && !debugLayoutPreview) {
    return null; // D66: Fase 04 inteira — zero nós, zero bytes.
  }
  if (adsEnabled && campaign === null && emptyBehavior === 'omit') {
    return null;
  }

  const formato = campaign
    ? campaign.creative.width >= 900
      ? '970x90'
      : campaign.creative.height > 250
        ? '160x600'
        : '300x250'
    : placement === 'left-rail'
      ? '160x600'
      : placement === 'right-rail'
        ? '160x300'
        : '320x100';
  const { w, h } = dimensoesDe(formato);

  if (debugLayoutPreview && campaign === null) {
    // Somente ambiente de teste: reserva pontilhada visível para auditoria.
    return (
      <div
        data-ad-debug={quotaId}
        role="presentation"
        aria-hidden="true"
        className="flex items-center justify-center rounded-xl border-2 border-dashed border-border bg-surface-muted text-xs text-text-muted"
        style={{ width: w, height: h, contain: 'layout size' }}
      >
        Reserva {w}×{h} · {quotaId}
      </div>
    );
  }

  if (campaign === null) {
    // placeholder neutro acessível (§3.3 cenário C), sem links externos.
    return (
      <div
        data-ad-slot={quotaId}
        style={{ width: w, height: h, contain: 'layout size', overflow: 'hidden' }}
        className="rounded-xl bg-surface-muted"
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      data-ad-slot={quotaId}
      style={{ width: w, height: h, contain: 'layout size', overflow: 'hidden' }}
    >
      {/* Renderização de campanha real é a fase de ativação (após CMP); o
          esqueleto 5A garante só a geometria reservada no SSR. */}
      <span className="sr-only">Publicidade · {campaign.creative.advertiserName}</span>
    </div>
  );
}
