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
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    globalNotFound: true,
  },
};

export default nextConfig;
