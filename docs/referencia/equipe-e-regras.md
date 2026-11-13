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

Atualizado pelo manager em 13/11/2026 (fim do dia): Fase 02 fechada (docs/16). Fase 03 em andamento, commit `753d0f5` = ciclo 3.1 etapas 0 (sitemap D35) e A (regras e fixtures de Lotofácil/Quina/Lotomania, `enabled:false`), aprovado pelo adm-eng.
- **3.1-B/Quina em curso, SEM commit** (árvore suja): op-logica (Antigravity, Terminal 6) alterou core/caixa-schema, adapt-common, quina/adapter, src/data/**, scripts/ingest.ts e testes; adm-eng adicionou `@vitest/coverage-v8` (D43, `npm run test:coverage`, meta 95% stmts/linhas e 90% branches em `src/lotteries/**`, base 88,5%).
- **Problema aberto:** a rodada de cobertura do op-logica travou (vitest com `--coverage` pendurado desde 16:58 e 17:25 de 13/11; provável teste novo em `core/check.test.ts` em loop). Processos vitest órfãos podem estar vivos e prendem o diretório `coverage`: conferir `Get-CimInstance Win32_Process` por `vitest`, encerrar com autorização do usuário, achar o teste que trava (rodar com timeout) e corrigir antes de commitar.
- **Limite OpenCode Go:** o plano semanal esgotou (reinicia 15/11 20:59); op-logica e op-front OpenCode inativos. op-logica atual = Antigravity (Terminal 6); worker novo exige `worker-start`, o Orca não reenvia a dispatch encerrado.
- **F8** (captura de payload parcial, só entre 20:00 e 21:30 BRT, até 3 GETs, lotofacil->quina->diadesorte, `tests/fixtures/<id>/<n>.caixa.partial.json`) NÃO foi feita em 13/11; refazer em outra noite.
- Pendências: 3.1-B Lotofácil e Lotomania (um PR por modalidade, D34, D42 remove duplicata em config.ts), validações adm-design/auditor-seg do ciclo 3.1, ciclos 3.2–3.4, relatório final; backfill continua suspenso (D36); graphify atualizado (código) em 13/11.
