import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AdCarousel } from '../AdCarousel';
import { AdSlot } from '../AdSlot';
import { AdsShell } from '../AdsShell';
import type { AdCampaign } from '../types';

/**
 * Etapa 5A (docs/19 §3.3/§3.4/§3.5/§8.2, D66/D21): unidade do esqueleto
 * INATIVO de anúncios — com `adsEnabled = false` (Fase 04 inteira) NENHUM
 * componente renderiza (0 nós, 0 bytes de JS, 0 terceiros); os modos
 * placeholder/debug reservam a geometria EXATA no SSR (CLS = 0).
 */

function limpar(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}

function markup(node: React.JSX.Element): string {
  return limpar(renderToStaticMarkup(node));
}

const CAMPANHA: AdCampaign = {
  id: 'c1',
  quotaId: 'top-carousel-1',
  startsAt: '2026-12-01T00:00:00Z',
  endsAt: '2026-12-31T23:59:59Z',
  status: 'active',
  desktopFormat: '970x90',
  mobileFormat: '320x100',
  creative: {
    imageUrl: '/ads/exemplo.png',
    alt: 'Campanha de exemplo',
    width: 970,
    height: 90,
    destinationUrl: '/sobre',
    rel: 'sponsored noopener noreferrer',
    advertiserName: 'Anunciante Exemplo',
  },
};

describe('AdSlot — D66: adsEnabled=false → null (0 nós, 0 bytes)', () => {
  it('não renderiza NADA com adsEnabled=false (Fase 04 inteira)', () => {
    expect(
      markup(
        <AdSlot
          quotaId="top-carousel-1"
          placement="main-carousel"
          campaign={CAMPANHA}
          adsEnabled={false}
        />,
      ),
    ).toBe('');
    expect(
      markup(
        <AdSlot
          quotaId="left-rail-1"
          placement="left-rail"
          campaign={null}
          adsEnabled={false}
          emptyBehavior="placeholder"
        />,
      ),
    ).toBe('');
  });

  it('debugLayoutPreview (restrito a teste) renderiza a reserva pontilhada', () => {
    const html = markup(
      <AdSlot
        quotaId="top-carousel-1"
        placement="main-carousel"
        campaign={null}
        adsEnabled={false}
        debugLayoutPreview
      />,
    );
    expect(html).toContain('data-ad-debug="top-carousel-1"');
    expect(html).toContain('contain:layout size');
    expect(html).toContain('Reserva 320×100');
  });

  it('debug da lateral reserva 160×600 (left) e 160×300 (right)', () => {
    expect(
      markup(
        <AdSlot
          quotaId="left-rail-1"
          placement="left-rail"
          campaign={null}
          adsEnabled={false}
          debugLayoutPreview
        />,
      ),
    ).toContain('Reserva 160×600');
    expect(
      markup(
        <AdSlot
          quotaId="right-rail-1"
          placement="right-rail"
          campaign={null}
          adsEnabled={false}
          debugLayoutPreview
        />,
      ),
    ).toContain('Reserva 160×300');
  });

  it('adsEnabled=true + campaign=null + omit → null ANTES do primeiro byte (CLS=0)', () => {
    expect(
      markup(
        <AdSlot
          quotaId="top-carousel-1"
          placement="main-carousel"
          campaign={null}
          adsEnabled
          emptyBehavior="omit"
        />,
      ),
    ).toBe('');
  });

  it('placeholder: geometria EXATA desde o SSR, contain layout size, sem links', () => {
    const html = markup(
      <AdSlot
        quotaId="top-carousel-1"
        placement="main-carousel"
        campaign={null}
        adsEnabled
        emptyBehavior="placeholder"
      />,
    );
    expect(html).toContain('data-ad-slot="top-carousel-1"');
    expect(html).toContain('width:320');
    expect(html).toContain('height:100');
    expect(html).toContain('contain:layout size');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('<a');
    expect(html).not.toContain('script');
  });

  it('campanha ativa: geometria reservada e rótulo "Publicidade" acessível', () => {
    const html = markup(
      <AdSlot quotaId="top-carousel-1" placement="main-carousel" campaign={CAMPANHA} adsEnabled />,
    );
    expect(html).toContain('Publicidade');
    expect(html).toContain('Anunciante Exemplo');
    expect(html).toContain('width:970');
  });
});

describe('AdCarousel — inativo: 0 bytes de JS (docs/19 §3.5)', () => {
  it('adsEnabled=false → null (0 nós)', () => {
    expect(
      markup(<AdCarousel campaigns={[CAMPANHA, CAMPANHA, CAMPANHA]} adsEnabled={false} />),
    ).toBe('');
  });

  it('debug: 3 reservas pontilhadas (top-carousel-1..3)', () => {
    const html = markup(<AdCarousel campaigns={[]} adsEnabled={false} debugLayoutPreview />);
    expect(html).toContain('data-ad-debug="carrossel"');
    expect(html).toContain('top-carousel-1');
    expect(html).toContain('top-carousel-3');
  });

  it('0 campanha + omit → null; + placeholder → reserva estática sem JS', () => {
    expect(markup(<AdCarousel campaigns={[]} adsEnabled />)).toBe('');
    const html = markup(<AdCarousel campaigns={[]} adsEnabled emptyBehavior="placeholder" />);
    expect(html).toContain('data-ad-carousel="vazio"');
    expect(html).not.toContain('<button');
  });

  it('1 campanha: renderização estática, SEM hidratação e SEM botões de rotação', () => {
    const html = markup(<AdCarousel campaigns={[CAMPANHA]} adsEnabled />);
    expect(html).toContain('aria-roledescription="carrossel"');
    expect(html).toContain('Publicidade');
    expect(html).not.toContain('<button'); // 0 KB de JS (docs/19 §3.5 item 2)
  });

  it('2–3 campanhas: estrutura acessível — região, controles 44×44, slides inert/aria-hidden', () => {
    const html = markup(<AdCarousel campaigns={[CAMPANHA, CAMPANHA, CAMPANHA]} adsEnabled />);
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-roledescription="carrossel"');
    expect(html).toContain('aria-label="Destaques comerciais"');
    expect(html).toContain('aria-pressed="false"'); // botão Pausar
    expect(html).toContain('inert=""'); // slides não ativos (§3.5 item 1)
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('1 de 3');
    // Controles ≥ 44×44 (min-h-11 min-w-11).
    expect(html.split('min-h-11 min-w-11').length - 1).toBe(3);
  });

  it('autoplay NUNCA liga no esqueleto (reduced-motion + Fase 04): sem script', () => {
    const html = markup(
      <AdCarousel campaigns={[CAMPANHA, CAMPANHA, CAMPANHA]} adsEnabled autoRotateMs={100} />,
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('setInterval');
  });
});

describe('AdsShell — 3 colunas SÓ com anúncios ativos (docs/18 §8.2)', () => {
  it('adsEnabled=false: children em coluna padrão, sem grades nem áreas mortas', () => {
    const html = markup(
      <AdsShell adsEnabled={false} esquerda={<div id="e" />} direita={<div id="d" />}>
        <p id="c">conteúdo</p>
      </AdsShell>,
    );
    expect(html).toContain('conteúdo');
    expect(html).not.toContain('id="e"');
    expect(html).not.toContain('id="d"');
    expect(html).not.toContain('grid');
    expect(html).not.toContain('max-w-[1320px]');
  });

  it('adsEnabled=true: grade de 3 colunas (160px laterais) só em ≥ 1280px', () => {
    const html = markup(
      <AdsShell adsEnabled esquerda={<div id="e" />} direita={<div id="d" />}>
        <p id="c">conteúdo</p>
      </AdsShell>,
    );
    expect(html).toContain('max-w-[1320px]');
    expect(html).toContain('hidden xl:block'); // só CSS, sem Vary (docs/18 §8.2)
    expect(html).toContain('id="e"');
    expect(html).toContain('id="d"');
  });
});
