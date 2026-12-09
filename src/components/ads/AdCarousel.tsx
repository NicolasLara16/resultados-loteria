import type { AdCarouselProps } from './types';
import { dimensoesDe } from './types';

/**
 * `AdCarousel` INATIVO (Etapa 5A; docs/19 §3.5, D66).
 *
 * Componente de SERVIDOR (sem `'use client'`):
 * - `adsEnabled === false` (Fase 04 inteira) → `null` — zero bytes de JS;
 * - `0` ou `1` campanha ativa → renderização ESTÁTICA sem hidratação;
 * - 2–3 campanhas → estrutura acessível completa (região, rótulo
 *   "Publicidade", controles 44×44 com `aria-pressed`, slides inativos
 *   `inert`/`aria-hidden`) — a ROTAÇÃO interativa (client ≤ 4 KB gzip) é da
 *   etapa de ativação; neste esqueleto os controles são estáticos e o
 *   autoplay NUNCA liga (prefers-reduced-motion + Fase 04).
 *
 * D21: nenhum script de terceiros; imagem só com dimensões explícitas e
 * `fetchPriority="low"` quando houver criativo.
 */
export function AdCarousel({
  campaigns,
  adsEnabled,
  emptyBehavior = 'omit',
  autoRotateMs: _autoRotateMs = 7000,
  debugLayoutPreview = false,
}: AdCarouselProps) {
  void _autoRotateMs; // autoplay: somente na ativação futura (≥ 7000 ms)
  if (!adsEnabled && !debugLayoutPreview) {
    return null; // D66: zero nós, zero bytes.
  }

  const ativas = campaigns.filter((c) => c.status === 'active');

  if (ativas.length === 0) {
    if (debugLayoutPreview) {
      return <AdCarouselDebug total={3} />;
    }
    if (emptyBehavior === 'omit') {
      return null;
    }
    return (
      <div
        data-ad-carousel="vazio"
        style={{ width: 320, height: 100, contain: 'layout size', overflow: 'hidden' }}
        className="rounded-xl bg-surface-muted"
        aria-hidden="true"
      />
    );
  }

  if (ativas.length === 1) {
    // Estático: sem hidratação, sem rotação (docs/19 §3.5 item 2).
    const c = ativas[0]!;
    const { w, h } = dimensoesDe('320x100');
    return (
      <section
        data-ad-carousel={c.quotaId}
        role="region"
        aria-roledescription="carrossel"
        aria-label="Destaques comerciais"
      >
        <p className="text-xs font-semibold text-text-muted">Publicidade</p>
        <div style={{ width: w, height: h, contain: 'layout size', overflow: 'hidden' }}>
          <span className="sr-only">Publicidade · {c.creative.advertiserName}</span>
        </div>
      </section>
    );
  }

  // 2–3 campanhas: esqueleto acessível (rotação interativa é a ativação futura;
  // hoje nenhum caminho chega aqui — adsEnabled=false na Fase 04).
  return (
    <section
      role="region"
      aria-roledescription="carrossel"
      aria-label="Destaques comerciais"
      data-ad-carousel="multi"
    >
      <p className="text-xs font-semibold text-text-muted">Publicidade</p>
      <div className="flex">
        {ativas.map((c, i) => {
          const { w, h } = dimensoesDe('320x100');
          const inativo = i !== 0;
          return (
            <div
              key={c.id}
              style={{ width: w, height: h, contain: 'layout size', overflow: 'hidden' }}
              aria-hidden={inativo || undefined}
              inert={inativo || undefined}
            >
              <span className="sr-only">
                {i + 1} de {ativas.length} · Publicidade · {c.creative.advertiserName}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex items-center gap-2">
        <button
          type="button"
          aria-pressed={false}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface text-sm font-semibold text-text"
        >
          Pausar
        </button>
        <button
          type="button"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface text-sm font-semibold text-text"
        >
          ‹
        </button>
        <button
          type="button"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface text-sm font-semibold text-text"
        >
          ›
        </button>
        <span className="text-xs text-text-muted">1 de {ativas.length}</span>
      </div>
    </section>
  );
}

/** Reserva pontilhada de teste (3 cotas do carrossel), restrita a debug. */
function AdCarouselDebug({ total }: { total: number }) {
  return (
    <div
      data-ad-debug="carrossel"
      role="presentation"
      aria-hidden="true"
      className="flex flex-col gap-2"
    >
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          className="flex items-center justify-center rounded-xl border-2 border-dashed border-border bg-surface-muted text-xs text-text-muted"
          style={{ width: 320, height: 100, contain: 'layout size' }}
        >
          Reserva 320×100 · top-carousel-{i + 1}
        </div>
      ))}
    </div>
  );
}
