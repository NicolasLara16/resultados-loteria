# Equipe, hierarquia e regras de operação

Este documento existe para que qualquer agente recriado (por reinício do Orca ou perda de contexto) retome o trabalho sem depender de memória de conversa. **Leia-o primeiro.**

## Projeto

Portal gratuito de resultados e conferência das loterias da CAIXA (Next.js 16, TypeScript estrito, Tailwind 4). Conferência de apostas 100% no navegador: apostas nunca são enviadas nem armazenadas no servidor. Sem cadastro. Deploy futuro em VPS Oracle com Docker + Coolify (fora do escopo atual). Sem AdSense nesta fase. Nunca apresentar dado simulado como oficial.

## Papéis e hierarquia

| Agente | Papel | Agente/ferramenta |
| --- | --- | --- |
| manager | coordena, decide, aceita marcos, fala com o usuário, commita | claude (sessão principal) |
| adm-eng | arquitetura e lógica; coordena e valida o op-logica | claude (opus) |
| op-logica | implementa regras, dados, API, testes de lógica | opencode |
| adm-design | design/UX; coordena e valida o op-front | antigravity |
| op-front | implementa a interface e testes visuais/E2E | opencode2 |
| auditor-seg | auditoria de segurança independente (não corrige código) | codex |

Fluxo: manager → adm-eng → op-logica; manager → adm-design → op-front; auditor-seg audita ao fim de cada ciclo. Workers terminados só aceitam novas mensagens se o manager as reenviar (o manager faz o relay).

## Onde está o contexto (leia antes de agir)

- `docs/00-arquitetura.md`: decisões D1–D36 (fonte de verdade das decisões).
- `docs/05` roadmap, `docs/07` regras das modalidades, `docs/09` contrato de dados, `docs/10` contrato de UI.
- `docs/11` design do volante, `docs/12` contrato das 8 modalidades, `docs/13` auditoria breve.
- `docs/14` plano da Fase 03, `docs/15` UX da Fase 03 (quando existirem).
- `docs/referencia/`: protótipo aprovado pelo usuário e pareceres.

## Grafo de código (graphify)

O repositório tem um grafo de conhecimento do código em `graphify-out/` (ignorado pelo git; `GRAPH_REPORT.md` resume módulos e nós mais conectados). Para dúvidas de **estrutura** (quem chama o quê, o que depende de um módulo), consulte antes de varrer arquivos: `graphify query "<pergunta>"` (ou `graphify path "A" "B"`, `graphify explain "X"`). O grafo cobre o código; as **decisões** estão em `docs/` e prevalecem sobre o grafo. Nós de documentos podem estar desatualizados. O manager atualiza o grafo (só código) ao fim de cada ciclo; não o reconstrua por conta própria.

## Regras de operação (valem para todos)

1. Trabalhar só dentro do repositório; nunca apagar nada fora dele.
2. Sem `git commit`/`push`: o manager commita por marco.
3. Só o adm-eng edita `package.json`, Dockerfile, CI, `eslint.config.mjs`, `tsconfig*`, `next.config.ts`, `src/proxy.ts`.
4. Protocolo `.gate.lock` (arquivo na raiz com nome do agente e hora) antes de `npm run build`, Playwright ou servidores. Lock com mais de 20 min é suspeito: avisar o manager antes de remover. Lint, typecheck, vitest e `format:check` não precisam de lock. Nunca deixar servidor rodando.
5. Codificação: UTF-8 sem BOM. Nunca gravar código com `Set-Content`, `Out-File` ou `>` do PowerShell 5.1; usar Write/Edit. O teste `tests/unit/encoding.test.ts` vigia isso.
6. Só afirmar “testado” o que foi executado; listar arquivos de configuração tocados; reportar falhas como falhas.
7. Rede: GET de leitura só nas URLs de `docs/01`, no máximo 1 requisição a cada 5 s, sem contornar anti-bot; em 403/captcha/ShieldSquare parar e reportar. Capturas novas só com autorização do manager. O backfill histórico (L7/N8) está **suspenso** até liberação explícita do manager (D36).
8. Nunca inventar premiação nem dados; sem logos ou marcas da CAIXA; preço só de tabela versionada com fonte e data.
9. Isolamento D21: volante e conferência só em `/[loteria]/conferir`; entre layouts usar `<a href>`, nunca `next/link`.
10. Ao concluir uma tarefa, reportar ao manager com `orca orchestration send --type worker_done` informando o `dispatchId` do próprio contexto, em resumo curto. Decisões novas devem ser registradas em `docs/`, não só em conversa.

## Estado de referência

Atualizado pelo manager em 17/11/2026 (fim do dia). HEAD `8530b3f`, árvore limpa, gates verdes (vitest 833/833; E2E 338/338 segundo o op-front).
- **Fase 03:** ciclo 3.1 fechado (Quina, Lotofácil, Lotomania habilitadas e auditadas). Ciclo 3.2 só a LÓGICA (Dia de Sorte, Dupla Sena, Timemania `enabled:false`; regras, capturas F1–F6, bloco de dados). Pendentes: UI/habilitação do 3.2 (Dia de Sorte → Dupla Sena; Timemania só com a lista de 80 times F7, PENDENTE por decisão: `caixa.gov.br/Downloads` fora da allowlist), ciclos 3.3 e 3.4, F8 (captura parcial só 20:00–21:30 BRT). Decisão do usuário pendente: terminar a Fase 03 antes ou depois da Fase 04.
- **Correção de atualização (docs/17, Etapa 0 da Fase 04):** causas-raiz achadas e corrigidas (CLI não compilava; `safeLookup` no formato errado para Node 22; URLs de fallback; catch-up; auto travado; sem agendador). A1–A6 + `UpdateStatus` feitos; guarda de rede único (`net.ts`); gate `npm run audit:gate` (exceção picomatch até 2026-12-17). Prova real: `npm run ingest:tick` contra a CAIXA → Mega 3086, Lotofácil 3831, Quina 7169, Lotomania 3000. **Falta:** revalidação do auditor-seg (CLI direta + gate D25) para fechar a Etapa 0. Backfill D36 segue SUSPENSO (decisão do usuário pendente). `.data` real ainda não existe (daemon não está rodando em lugar nenhum).
- **Fase 04 (autorizada; só planejamento até a Etapa 0 fechar):** docs/18 (SEO/performance/qualidade, D57–D66), docs/19 (UX/editorial/7 cotas de publicidade INATIVAS, nunca no conferidor). Sem AdSense/telemetria/deploy.
- **Revisão mobile v2 (pedido do usuário: "pouco prático no celular"):** M1 e M2 commitadas (1º volante 1073→375 px; barra inferior sticky; Entrada rápida em memória). **M3 pendente** (PrizeTable em cards, input 16 px, paisagem, textos ≥12 px, dark, skeleton/error) com o op-front; adm-design valida M1/M2 pelas capturas em `test-results/capturas-mobile/`. Depois: meu gate completo (build com `DATA_DIR` + Playwright), validação do adm-design e auditoria.
- **Regras operacionais aprendidas:** o `next build` do E2E exige `DATA_DIR=<repo>/.data-e2e`; reaproveitar agentes vivos (`worker-show` → `liveness`) em vez de criar novos; sessões `exited` não aceitam mensagem; o Orca não fecha abas de agentes (o usuário fecha); nunca editar código com PowerShell 5.1 (Set-Content corrompe a codificação); rodar testes em primeiro plano com timeout; backfill, F8 e novos GETs só com autorização.
- **Agentes:** OpenCode (GLM-5.3-Flash) = op-logica/op-front; Claude Opus = adm-eng; Antigravity (Gemini) = adm-design; Codex = auditor-seg. Se o Orca reiniciar, os agentes morrem: recriar por `worker-start --spec-file` (specs em scratchpad) lendo este documento primeiro.
