import type { NextConfig } from 'next';

/**
 * Configuração base do C0.
 * - `output: 'standalone'`: imagem Docker enxuta (docs/06 §2).
 * - `globalNotFound`: com dois root layouts (D21) não existe layout único
 *   para compor o 404 de URLs sem rota; ver src/app/global-not-found.tsx.
 * - Headers/CSP por classe de rota ficam em src/proxy.ts (D21).
 */
const nextConfig: NextConfig = {
  output: 'standalone',
  // Etapa G (docs/18 §2.3/§2.5): não há imagens raster; sem otimizador de
  // imagens em runtime (tira o sharp do caminho crítico e do multi-arch).
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    globalNotFound: true,
    // E1 (Fase 05): rootfs read_only no container. Sem isto o Next 16 grava as
    // páginas ISR regeneradas em .next/server/app (somente leitura) e registra
    // "Failed to update prerender cache" a cada revalidate. Com false a
    // regeneração fica só no cache em memória (50 MB por réplica); o HTML do
    // build continua sendo lido do disco. Não usamos fetch cache no render.
    isrFlushToDisk: false,
  },
};

export default nextConfig;
