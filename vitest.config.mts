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
    // Timeout é TETO, não piso: testes rápidos não mudam. 5 s (default) era
    // apertado no runner de CI (2 vCPU, 83 arquivos em forks sob carga) para
    // testes de I/O real (tmpdir/fixtures) e spawn de CLI — flake do run
    // 48687934316 (npm test 1m37s, 4 timeouts), verde no run anterior.
    testTimeout: 20_000,
    // Paralelismo limitado SOMENTE no CI: 83 forks concorrentes em 2 vCPU
    // competem por disco/CPU e atrasam todos. Local mantém o paralelismo
    // completo. Nenhum teste removido ou pulado.
    ...(process.env.CI ? { maxWorkers: 2 } : {}),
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
