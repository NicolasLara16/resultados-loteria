/**
 * Provider do `DrawService` para as páginas (docs/09 §2.1/§2.2).
 *
 * PRODUÇÃO APENAS: delega a `getDrawService()` de src/data/service.ts (L3, do
 * op-logica), que lê o volume `DATA_DIR` (padrão `./data`) com verificação
 * sha256+schema+consistência e devolve `unavailable` quando não há snapshot —
 * nunca dado inventado (P2/D28).
 *
 * Para testes/E2E: o manager decidiu (B1) que NÃO há troca de fonte aqui; o
 * E2E roda o servidor com `DATA_DIR=.data-e2e` contendo um snapshot REAL
 * gerado pelo store do L5 a partir das fixtures oficiais (docs/09 §8), e o
 * `createFixtureService()` fica restrito a arquivos de TESTE (vitest).
 *
 * Este arquivo é o ÚNICO ponto de import das páginas — existe para manter a
 * página desacoplada do caminho interno do service.
 */

import { getDrawService } from '@/data/service';

export { getDrawService };
