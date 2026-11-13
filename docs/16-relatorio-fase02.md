# 16 — Relatório consolidado da Fase 02 (Mega-Sena MVP)

Fechamento em 13/11/2026, commit `0fe36c0` (local, sem push). O usuário autorizou a Fase 03 antes deste relatório; ele registra o que foi entregue e o que fica condicionado.

## 1. Funcionalidades entregues

- **Dados (C1):** camada `src/data` com snapshot íntegro (escritor único por lease, escrita atômica, manifesto sha256, leitura com validação e falha fechada), CLI de ingestão (`scripts/ingest.ts`: auto, latest, contest, verify, unlock), fontes com SSRF seguro (allowlist, HTTPS, sem redirect, timeout, tamanho máximo, classificador CIDR), cadeia de fallback D26 e estados `ok | stale | not-found | unavailable`. Nunca inventa resultado.
- **Páginas e SEO (C2):** home, hub, concurso por número, histórico paginado, API `/api/resultados/[loteria]/[numero]`, sitemap só com dados reais (D35 em andamento), robots, JSON-LD, metadados, estados de carregamento/erro/stale/parcial.
- **Conferidor (C3):** volante realista em `/[loteria]/conferir` (cartões coloridos por modalidade, cartão de papel, painel "Seu jogo", Surpresinha, valor da aposta por tabela versionada), motor genérico `core/check.ts` analítico (D14), 100% no navegador.
- **Contratos das 8 modalidades** (docs/11, 12) e design aprovado; apenas a Mega-Sena está habilitada.

## 2. Arquivos

Código: `src/data/**`, `src/lotteries/**`, `src/components/{lottery,confere,volante}/**`, `src/app/**`, `src/lib/**`, `src/styles/tokens.css`, `scripts/ingest.ts`. Testes: `src/**/__tests__`, `tests/{unit,e2e,support,fixtures}`. Configs tocadas: `eslint.config.mjs`, `.gitignore` (`/data/`, antes ignorava `src/data`), `.github/workflows/ci.yml` (actions por SHA), `playwright.config.ts`, `package.json`. Documentos: docs/00 a 16.

## 3. Comandos locais

`npm ci --ignore-scripts` · `npm run dev` · `npm run build` · `npm run lint` · `npx tsc --noEmit` · `npm run format:check` · `npx vitest run` · `npx playwright test` (com `.gate.lock` e snapshot em `.data-e2e`) · `npx tsx scripts/ingest.ts <comando>`.

## 4. Resultados dos testes (executados)

- Vitest: **394/394** (30 arquivos). Format, lint e typecheck limpos.
- Build de produção: OK. E2E Playwright: **68/68** (isolamento D21, fase B/C, acessibilidade axe, privacidade com aposta sentinela).
- Lighthouse nas 6 rotas (rodada anterior): performance ≥ 0,95, acessibilidade 1,0, boas práticas ≥ 0,9.
- Backfill histórico **não executado** (suspenso, D36). Teste contra a Caixa a partir da VPS **não realizado**.

## 5. Auditoria de segurança

Auditor-seg independente em rodadas (docs/08, docs/13). Resultado final: **nenhum crítico e nenhum alto remanescente**; recomenda o aceite condicionado ao procedimento de quiescência no `unlock`. Corrigidos: leitura fail-closed (ALTO-1), trava de escrita sem recuperação automática (N1), IPv6/CIDR (MEDIO-1), `fsync` (MEDIO-3), validação antes de rename (N2), descritor (N3), contraste do aviso stale, teste de privacidade nas duas rotas (MEDIO-2). Riscos residuais aceitos: janela do `unlock` concorrente sem quiescência (MÉDIO), log do servidor sem observação direta (limite documentado), 8 avisos moderados só em ferramentas de desenvolvimento.

## 6. Limitações e pendências

- Só a Mega-Sena habilitada; histórico limitado ao snapshot disponível até o backfill (D36).
- Pendentes de infraestrutura (fora do escopo): Docker/Coolify/VPS, repositório remoto e CI real, P1 (acesso da VPS à Caixa), backup, revisão legal/CMP e CSP informativa antes do AdSense.
- Lighthouse rodado com domínio de exemplo. Sitemap com filtro D35 pendente para a Fase 03.

## 7. Recomendações

Seguir o plano da Fase 03 (docs/14), habilitando uma modalidade por PR (D34); repetir o teste sentinela ao entrar lote/CSV; liberar o backfill por janela recente (D36) quando o usuário aprovar; manter os `docs/` como memória única da equipe.
