# Auditoria breve de segurança — delta após `docs/08`

Escopo: código em `cdbbdaa` e working tree em 12/11/2026 (volante N6, motor, docs/11–12). Revisão estática, sem alterar código, iniciar servidor, executar build ou consultar fontes da CAIXA. `npm audit` foi executado; os testes E2E existentes foram **lidos, não reexecutados**.

## Achados

### Crítico

Nenhum achado crítico confirmado neste escopo.

### Alto

| Local | Evidência e risco | Correção sugerida |
| --- | --- | --- |
| `src/data/repository/store.ts:40–69`, `src/data/ingest/run.ts:187–211` | `readExisting` converte **qualquer** erro que não seja `SnapshotCorruptError` em snapshot vazio: JSON/manifesto malformado, `TypeError` em `meta.generator`, `EACCES` e erro de I/O. `persist` pode então gravar o novo resultado sobre o histórico anterior; a falha fechada prometida para corrupção não vale nesse caminho. | Retornar vazio apenas quando **ambos** os arquivos não existem (`ENOENT` inicial); tratar parse, manifesto incompleto, ausência de apenas um arquivo e I/O como corrupção/erro impeditivo. Validar o manifesto por schema também na escrita/merge. |
| `src/data/repository/store.ts:23,247–253,256–278`, `src/data/ingest/run.ts:470–528` | Lock expira após 15 min, mas backfill aceita até 100 mil concursos com 5 s entre consultas. Outra CLI pode apagar o lock do processo ainda ativo e tornar-se segundo escritor; ao finalizar, o primeiro processo apaga o lock do segundo. Perda/corrupção de snapshot e divergência de manifesto são possíveis. | Não recuperar lock só por idade: confirmar morte do dono, usar lease com renovação e token de posse, e remover no `finally` somente se ainda for o mesmo lock; limitar/diminuir a seção crítica do backfill. |

### Médio

| Local | Evidência e risco | Correção sugerida |
| --- | --- | --- |
| `src/data/sources/http.ts:69–85,110–139` | A checagem de IPv6 mapeado para IPv4 cobre só forma decimal (`::ffff:10.0.0.1`); formas hexadecimais equivalentes e outras faixas especiais de IPv6 não são rejeitadas. A allowlist fixa, HTTPS/443 e DNS pinado reduzem a exposição, mas uma resolução maliciosa/comprometida pode contornar a barreira de endereços privados. | Normalizar/classificar endereços via parser de IP por CIDR; rejeitar todas as faixas não globais e adicionar vetores IPv4-mapeados hexadecimais aos testes. Validar também regras de egress na VPS. |
| `tests/e2e/fase-b-c.spec.ts:133–151`, `tests/e2e/isolamento.spec.ts:116–136` | O teste com aposta percorre só `/mega-sena/conferir`; `/conferir` é testado apenas no carregamento sem interação. O listener rejeita métodos não GET/HEAD, terceiros e apenas três nomes de query; não inspeciona URL/corpo completo, `sendBeacon`, storage, logs ou transição após uma página informativa. É **lacuna de prova**, não vazamento observado. | Exercitar aposta sentinela nas duas rotas, interceptar todas as requisições e corpos/URLs, verificar URL/hash/storage e logs, e repetir a entrada após navegação de documento; manter o teste sem dados reais de aposta. |
| `src/data/repository/store.ts:160–170,208–232` | `tryFsync` engole erros também em Linux, embora o comentário exija durabilidade na VPS. Após queda de energia, rename sozinho pode não preservar o par snapshot/manifesto; o leitor falha fechado, mas há perda de disponibilidade/dados. | Em Linux, propagar falhas de `fsync` de arquivos/diretório; manter o modo best-effort apenas para Windows local e testar recuperação. |

### Baixo

| Local | Evidência e risco | Correção sugerida |
| --- | --- | --- |
| `.github/workflows/ci.yml:17–23` | `checkout@v4` e `setup-node@v4` ainda usam tags mutáveis (TODO conhecido), embora permissões sejam `contents: read` e `persist-credentials: false`. | Fixar as duas actions por SHA verificado. |
| `src/lib/security/headers.ts:50–70` | A CSP **informativa** ainda permite `unsafe-inline` em script e style; a classe ferramentas usa nonce em ambos e não inclui `unsafe-inline`. Risco residual aceito em D21, ampliado se dados externos forem interpolados em script inline. | Antes de AdSense/CMP, revisar CSP aplicada e serialização de JSON-LD; não transferir exceções da classe informativa às ferramentas. |

## Controles observados e limites

- **Privacidade:** `src/components/confere/BetBoard.tsx:52–82` e `src/components/volante/VolanteBoard.tsx:34–62` guardam seleção em `useState`; não há `fetch`, beacon, storage ou serialização de dezenas em URL nesses componentes. `/conferir` e `/{loteria}/conferir` recebem somente concurso/resultado no SSR; `?concurso=` é número público. O root layout de ferramentas não importa anúncios/telemetria, e a CSP de `src/lib/security/headers.ts:30–48` restringe conexão a `self`, com nonce, `strict-dynamic`, `no-store` e `no-referrer` em `:87–96`. Isso sustenta o desenho, mas a garantia em runtime depende do teste ampliado acima.
- **D21 e headers:** `src/proxy.ts:10–33` aplica as três classes; ferramentas usam `style-src 'self' 'nonce-…'` sem `unsafe-inline`; `GameSelector.tsx:53–63` usa `<a href>` e a busca no código não achou `next/link` nas rotas de conferência. Os testes `isolamento.spec.ts` cobrem documento novo/CSP e ausência de hosts terceiros no carregamento. Não foi revalidada a resposta HTTP real nesta rodada.
- **API:** `src/app/api/resultados/[loteria]/[numero]/route.ts:115–132` exige ID exato habilitado e `ultimo` ou 1–6 dígitos; não usa parâmetro em caminho de arquivo nem URL externa, evitando path traversal/SSRF por essa rota. Erros têm mensagens fixas sem paths (`:49–58,79–104`), JSON/nosniff/CORP (`:40–45`) e CSP de API pelo proxy. Sem entrada de aposta, CORS explícito ou proxy genérico. Rate limit do Traefik não foi verificado.
- **Ingestão e motor:** `http.ts:151–218` exige host fixo, HTTPS/443, recusa redirect, timeout de 10 s e corpo de 1 MB; `read.ts:75–169` verifica hash/schema/consistência antes de servir. `check.ts:69–215` valida tamanho, faixa e duplicatas; `combinatorics.ts:25–64` usa BigInt e recusa resultado acima de `MAX_SAFE_INTEGER`, sem expansão combinatória em runtime. A UI limita Mega a 20 dezenas (`BetBoard.tsx:88–91`) e não há entrada remota de aposta no servidor. Nenhum caminho de prototype pollution foi identificado (uso de `Map`/`Set`, sem merge em objeto global). Arrays hostis enormes podem custar CPU na API pura de validação, mas não são alcançáveis pelas rotas atuais.
- **Dependências e operação:** `npm audit --json`: **0 crítico, 0 alto, 8 moderados** na cadeia de ferramentas de lint (`minimatch`/TypeScript ESLint); `npm audit --omit=dev --audit-level=moderate`: **0 vulnerabilidades**. `package.json:48–50` fixa override `basic-ftp=6.2.6`; `.npmrc`, CI e Docker usam lockfile/`npm ci --ignore-scripts`. `.gitignore` ignora `.env*` exceto `.env.example`, e `git ls-files` mostrou só `.env.example`; não fiz varredura de segredos no histórico. Dockerfile fixa imagem por digest, `USER node`, volume `/app/data` e porta interna; não validei rootfs somente leitura, permissões do volume, secrets no Coolify, Traefik/NSG, backup ou execução da imagem.

**Não verificado:** testes unitários/E2E, build, servidor/headers HTTP reais (respeito a `.gate.lock`), comportamento de snapshot sob corrida/falha de disco, conectividade/egress da VPS, configuração Docker/Coolify/Traefik/GitHub, logs operacionais, AdSense/CMP e política LGPD em produção. Nenhum dado da CAIXA foi capturado nesta auditoria.

## Reavaliação das correções — 13/11/2026

Escopo: leitura do código e dos testes após as correções; `npx vitest run src/data/__tests__/store-cli.test.ts src/data/sources/__tests__/http.test.ts` passou (2 arquivos, 43 testes). Sem build, Playwright, servidor da aplicação ou consulta à CAIXA. Os testes de CLI usam somente servidor HTTP local e fixtures já existentes.

| Achado | Veredito | Evidência e limite |
| --- | --- | --- |
| **ALTO-1** | **CORRIGIDO** | `src/data/repository/store.ts:44–112`: vazio só se ambos os arquivos dão `ENOENT`; arquivo único, parse/schema/checksum/I/O inválidos impedem a escrita. `store.ts:291–295` valida o manifesto também na escrita. `src/data/__tests__/store-cli.test.ts:539–607` cobre corrupção, manifesto, arquivo ausente, `EACCES` e ambos ausentes. Há risco novo na ordem da escrita, abaixo. |
| **ALTO-2** | **PARCIAL** | `src/data/repository/store.ts:305–319,390–408,411–450`: lease com token/PID/hostname/heartbeat, recuperação só após expiração e dono morto no mesmo host, liberação condicionada ao token; `src/data/ingest/run.ts:514–528,535–547` confere `lockIsOurs` antes de persistir cada lote do backfill. Porém a recuperação faz leitura → `rmSync` → `openSync('wx')` sem comparação atômica do lease antigo: dois recuperadores simultâneos podem apagar o lock novo um do outro e executar como escritores. Ver novo achado N1. |
| **MEDIO-1** | **CORRIGIDO** | `src/data/sources/http.ts:71–105,172–203` classifica CIDRs com `BlockList`, reclassifica IPv4 mapeado em IPv6 hexadecimal e recusa `64:ff9b::/96`; `src/data/sources/__tests__/http.test.ts:41–88` inclui os vetores. Regras de egress da VPS permanecem fora deste escopo. |
| **MEDIO-2** | **ABERTO** | `tests/e2e/fase-b-c.spec.ts:133–152` ainda testa aposta somente em `/mega-sena/conferir` e inspeciona método, hosts e três nomes de query; `tests/e2e/isolamento.spec.ts:130–149` carrega ambas as rotas sem aposta sentinela. Falta prova nas duas rotas após navegação, com URL/corpo completo, storage e logs. E2E lido, não executado. |
| **MEDIO-3** | **CORRIGIDO** | `src/data/repository/store.ts:222–235` propaga erro de `fsync` em Linux; tolera apenas `EPERM`/`EISDIR`/`EINVAL` em Windows. `src/data/__tests__/store-cli.test.ts:609–665` cobre erro `EIO` em Linux e exceções Windows. Ver N3 para descritor aberto em falha. |
| **BAIXO-1** | **CORRIGIDO** | `.github/workflows/ci.yml:25–30` fixa `checkout` em `11d5960a326750d5838078e36cf38b85af677262` e `setup-node` em `49933ea5288caeca8642d1e84afbd3f7d6820020`; `git ls-remote` confirmou ambos como `refs/tags/v4.4.0` nos respectivos repositórios oficiais. |
| **BAIXO-2** | **CORRIGIDO** quanto ao registro | `docs/00-arquitetura.md:233` registra CSP informativa e serialização de JSON-LD como pendência **bloqueante para ativar AdSense/CMP**. A mitigação em código continua pendente pelo próprio gate. |

### Novos riscos observados nas correções

- **N1 / alto — corrida na recuperação do lease:** `src/data/repository/store.ts:411–450` remove por caminho o lock vencido após ler token/PID, sem verificar que o arquivo removido ainda é o mesmo. Dois processos que leiam o mesmo lease morto podem intercalar remoção/criação e terminar ambos com `fn` em execução; `run.ts:202–224` nem verifica token antes de `writeSnapshot`. Recuperação precisa ser atômica/serializada e testada com dois recuperadores concorrentes. Os testes atuais (`store-cli.test.ts:231–249`) exercitam só um recuperador.
- **N2 / médio — manifesto validado depois de publicar `draws.json`:** `src/data/repository/store.ts:273–295` faz `rename` de `draws.json` antes de validar `meta`. Se `checkedAt`/`lastFetchedAt` ou outro campo for inválido, lança erro, mas deixa o novo `draws.json` sobre o antigo com manifesto velho; a leitura seguinte falha fechada. Validar todos os insumos e o manifesto antes de qualquer `rename`.
- **N3 / baixo — descritor não fechado em erro de `fsync`:** `src/data/repository/store.ts:222–235` só chama `closeSync` após `fsyncSync`; exceção deixa o descritor aberto até o fim do processo, inclusive na exceção Windows tolerada. Fechar em `finally`.

Heartbeat é cancelado em `finally` (`store.ts:403–408`), portanto não foi observado intervalo persistente após liberação. O novo teste de privacidade de rede permanece pendente; não há evidência E2E nova para a promessa de aposta inteiramente local.
