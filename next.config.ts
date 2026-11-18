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
  },
};

export default nextConfig;
