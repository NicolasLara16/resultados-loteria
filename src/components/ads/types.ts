/**
 * Contratos puros de apresentação dos slots de anúncio (Etapa 5A; docs/19
 * §3.4, D66). APENAS tipos — bloqueados fora de `(informativo)` pelo ESLint
 * (`ADS_PATTERNS` em eslint.config.mjs; provado em tests/unit/lint-d21.test.ts).
 *
 * Fase 04: `adsEnabled = false` GLOBAL (D66) — nada é renderizado, nenhum
 * script de terceiros, zero bytes de JS. Os componentes consomem estes tipos.
 */

export type AdQuotaId =
  | 'top-carousel-1'
  | 'top-carousel-2'
  | 'top-carousel-3'
  | 'left-rail-1'
  | 'left-rail-2'
  | 'right-rail-1'
  | 'right-rail-2';

export type AdPlacement = 'main-carousel' | 'left-rail' | 'right-rail';

export type AdFormat = '970x90' | '728x90' | '320x100' | '300x250' | '160x300' | '160x600';

export interface AdCreative {
  /** URL interna ou CDN autorizada na CSP futura; imagem com dimensões explícitas. */
  imageUrl: string;
  alt: string;
  width: number;
  height: number;
  destinationUrl: string;
  /** Atributos seguros obrigatórios em links patrocinados. */
  rel: 'sponsored noopener noreferrer';
  advertiserName: string;
}

export interface AdCampaign {
  id: string;
  quotaId: AdQuotaId;
  /** Janela de veiculação em ISO-8601 (avaliada no servidor/snapshot, nunca relógio instável). */
  startsAt: string;
  endsAt: string;
  status: 'active' | 'paused' | 'ended';
  /** Restrição opcional por slug de modalidade (ausente = todas as informativas). */
  targetLotteries?: readonly string[];
  /** Reserva responsiva por breakpoint. */
  desktopFormat: AdFormat;
  mobileFormat: AdFormat;
  creative: AdCreative;
}

export interface AdSlotProps {
  quotaId: AdQuotaId;
  placement: AdPlacement;
  campaign: AdCampaign | null;
  /** Feature flag global: false durante toda a Fase 04 (D66). */
  adsEnabled: boolean;
  /** Comportamento quando `adsEnabled === true` e `campaign === null`. */
  emptyBehavior?: 'omit' | 'placeholder';
  /** Modo somente-teste para inspeção visual de reservas sem campanha. */
  debugLayoutPreview?: boolean;
}

export interface AdCarouselProps {
  campaigns: readonly AdCampaign[]; // até 3 cotas: top-carousel-1..3
  adsEnabled: boolean;
  emptyBehavior?: 'omit' | 'placeholder';
  /** Intervalo mínimo >= 6000 ms quando autoplay estiver ligado; ignorado se reduced-motion. */
  autoRotateMs?: number;
  debugLayoutPreview?: boolean;
}

/** Dimensões (px) por formato — reserva EXATA no SSR (CLS = 0, docs/19 §3.3). */
export const AD_DIMENSOES: Readonly<Record<AdFormat, { w: number; h: number }>> = Object.freeze({
  '970x90': { w: 970, h: 90 },
  '728x90': { w: 728, h: 90 },
  '320x100': { w: 320, h: 100 },
  '300x250': { w: 300, h: 250 },
  '160x300': { w: 160, h: 300 },
  '160x600': { w: 160, h: 600 },
});

/** Extrai largura/altura de um `AdFormat` ("320x100" → { w: 320, h: 100 }). */
export function dimensoesDe(formato: AdFormat): { w: number; h: number } {
  return AD_DIMENSOES[formato];
}
