import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `server-only` lança fora do bundle "react-server" do Next; nos testes de
      // unidade (Node puro) usa-se o módulo vazio do próprio pacote.
      'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'tests/unit/**/*.test.ts',
      'tests/ops/**/*.test.ts',
    ],
    exclude: ['node_modules/**', '.next/**', 'tests/e2e/**'],
    // Cobertura só com `npm run test:coverage` (docs/14 §4.1: meta ≥ 95% em
    // src/lotteries/**, medida pelo adm-eng no fechamento de cada ciclo).
    // SEM thresholds por ora: `npm test` e o CI não mudam. O gate entra no CI
    // quando a linha de base atingir a meta (docs/00 §11, D43).
    coverage: {
      provider: 'v8',
      include: ['src/lotteries/**'],
      exclude: ['**/__tests__/**'],
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
