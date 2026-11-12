# 05 — Roadmap e MVP

> Responsável: adm-eng · Status: rascunho v2 (2026-11-11), com os gates do [docs/08](08-revisao-seguranca-ciclo0.md) · Base: [00 Arquitetura](00-arquitetura.md) (decisões §11), [02](02-ux-paginas-fluxos.md), [03](03-plano-frontend.md), [04](04-seguranca-privacidade.md), [07](07-regras-modalidades.md)

## 1. Definição do MVP (Mega-Sena)

O MVP é o menor produto publicável e útil:

1. **Resultado mais recente** da Mega-Sena: dezenas, data, local, rateio por faixa, acumulado e estimativa do próximo concurso.
2. **Histórico**: lista paginada de todos os concursos (`/mega-sena/historico`), busca por número e uma página por concurso (`/mega-sena/concurso/[n]`).
3. **Conferidor individual**: uma aposta com 6 a 20 dezenas (docs/07 §2) contra um concurso escolhido. Mostra acertos e faixas, incluindo o desdobramento combinatório de apostas com mais de 6 dezenas.
4. **Conferidor múltiplo**: várias apostas (texto colado ou arquivo local) contra um concurso ou um intervalo de concursos, com resumo agregado.
5. Páginas institucionais: Sobre, **Política de Privacidade** (redação precisa conforme docs/04 §2.6: apostas não são transmitidas, mas o servidor trata dados técnicos como IP e logs), Termos de Uso e aviso de que a conferência oficial é a da CAIXA.
6. Deploy em produção no Coolify com HTTPS, ingestão automática, healthcheck e backup.

Ficam **fora do MVP**: outras modalidades, estatísticas e frequências, AdSense ativo, notificações, PWA offline, compartilhamento de apostas, contas de usuário (estas nunca).

## 2. Ciclos incrementais

Cada ciclo termina com o pipeline verde (lint, typecheck, testes, build), revisão do adm-eng e validações específicas listadas abaixo. Só se avança com o aceite do manager.

### C0 — Fundação (sem funcionalidade de negócio)
**Pré-condição (docs/08):** D21 (isolamento por dois root layouts) e D22 (ingestão só por CLI) registradas no docs/00. ✔ no plano.
- Scaffold Next.js, TS strict, Tailwind, ESLint/Prettier, Vitest, Playwright e estrutura de pastas do docs/06, já com os dois root layouts `(informativo)` e `(ferramentas)` e **sem** `app/layout.tsx`.
- **Spike de isolamento**: página informativa vazia e conferidor vazio. Prova a navegação de documento completa e a CSP por classe (D21).
- `middleware.ts` com as três classes de headers (informativo, ferramentas, API).
- Dockerfile multi-stage + `/api/health` + app em branco publicado no Coolify (domínio provisório e TLS).
- CI (GitHub Actions ou equivalente).

**Aceite**
- [ ] `npm run lint && npm run typecheck && npm test && npm run build` passam localmente e no CI.
- [ ] A imagem builda para `linux/arm64` e roda como usuário não-root. `/api/health` responde 200 em produção.
- [ ] Lighthouse da página em branco: Perf ≥ 95, A11y = 100.
- [ ] Nenhum dado de loteria (real ou fictício) exibido.
- [ ] Nenhuma rota `/api/internal/*`. As únicas rotas de API são `/api/health` e (a partir do C2) `/api/resultados` em GET (D22).
- [ ] **Isolamento (D21)**: E2E prova que a entrada em `/conferir` e `/mega-sena/conferir` por CTA, menu, URL direta e voltar/avançar gera documento novo, e que a resposta final traz a CSP **enforced** com nonce. Lint bloqueia `next/link`/`router` para `/conferir` e import de `components/ads` em `(ferramentas)`.
- [ ] **Headers (M6)**: as três classes de headers foram verificadas na **resposta final atrás do proxy** (Traefik/Coolify), não só localmente.
- [ ] **Plataforma (M5)**, evidência anexada ao PR/relatório:
  - UID efetivo não-root;
  - rootfs somente leitura, com graváveis só `/app/data` e `/app/.next/cache`;
  - sem `privileged` e sem socket Docker;
  - limites de CPU/memória/pids;
  - porta 3000 **sem binding público** (alcançável só na rede interna do proxy);
  - NSG da Oracle e firewall do host liberando só 80/443 e SSH por origem restrita;
  - SSH só por chave;
  - painel Coolify com HTTPS, 2FA e cadastro fechado;
  - rate limit Traefik em `/api/*` testado, preservando o IP real confiável, sem bloquear o healthcheck e sem rota alternativa de bypass.
- [ ] **Cadeia de suprimentos (B6)**:
  - `package-lock.json` versionado e `npm ci` no CI e na imagem;
  - pacotes novos e seus scripts de instalação revisados;
  - imagem base com versão **e digest** fixados;
  - `npm audit` (advisories) no CI, com achados altos/críticos tratados antes do deploy;
  - sem `npm audit fix` automático nem atualização automática sem revisão.
- [ ] **Configuração e segredos (B5)**: nenhum segredo em Git, na imagem ou em `NEXT_PUBLIC_*`. Hosts externos fixos em código (não em env). O `.env.example` só tem chaves sem valor.
- [ ] **Fonte externa (gate de saída C0 / entrada C1)**: teste a partir da VPS Oracle da API CAIXA (`servicebus2` e `servicebus3`) e do XLSX, com status, headers relevantes e latência registrados, **sem contornar** ShieldSquare/Azion. Se houver bloqueio, o manager decide a estratégia antes do C1.

### C1 — Dados da Mega-Sena
- Módulo `lotteries/megasena`: schema Zod do payload, `adapt`, regras de consistência.
- `DrawRepository` (JSON em volume) com gravação atômica.
- Script de ingestão **CLI** (`latest`, `backfill`, `refresh-parcial`, `reconcile`) com fallback (docs/01), sem endpoint HTTP (D22). As páginas atualizam por revalidação por tempo (D24).
- Tarefa agendada no Coolify e backup do volume.

**Aceite**
- [ ] Resultado do teste de acesso a partir da VPS (gate de saída do C0) aprovado pelo manager. Se houver bloqueio, a estratégia revisada está registrada.
- [ ] **SSRF/fonte (M1)**: hosts, esquema, porta e caminhos fixos em código. Testes automatizados de: redirect recusado, timeout, resposta acima do limite de bytes recusada, host resolvendo para IP privado/link-local/metadata recusado, concorrência 1. Dado de fallback sempre `verifiedOfficial=false`, com **rótulo público inequívoco** ("espelho comunitário, confirmação oficial pendente"), nunca chamado de "oficial". Se todas as fontes falharem, o site mostra o último oficial datado e o estado "atualização pendente".
- [ ] **Snapshot (M2/D23)**:
  - lock impede dois escritores (teste com duas execuções simultâneas);
  - gravação atômica;
  - permissões 0750/0640 verificadas;
  - manifesto com `sha256`;
  - **leitura valida** checksum, schema e consistência; snapshot adulterado ou truncado em teste → **falha fechada** + health degradado + alerta;
  - backup externo criptografado configurado;
  - **restore testado** a partir do backup e a partir do XLSX.
- [ ] **XLSX (M4)**: limites de bytes da resposta (≤ 5 MB), descompactado (≤ 50 MB), entradas/linhas (≤ 10 mil) e tempo (≤ 30 s) testados com arquivos malformados ou "zip bomb" sintéticos de teste. Arquivo inválido é rejeitado **antes** de tocar o snapshot. SHA-256 e origem do download registrados.
- [ ] Nenhuma rota de ingestão/revalidação exposta (D22): a varredura de rotas do build lista só `/api/health` e `/api/resultados`.
- [ ] Backfill via XLSX oficial (docs/01 §2). Backfill completo: número de concursos salvos igual ao `numero` do último concurso oficial, sem lacunas.
- [ ] **Validação cruzada**: 30 concursos aleatórios + 5 marcos (1, 1000, 2000, último, último-1) comparados campo a campo com a fonte oficial. Divergência zero.
- [ ] Payload inválido ou alterado (fixture adulterada) é rejeitado e nada é gravado. Teste automatizado.
- [ ] Fluxo `parcial → completo` testado. Fallback testado com a CAIXA simulada fora do ar. Reconciliação `verifiedOfficial` testada, inclusive o caso de divergência (docs/00 §3.1).
- [ ] Polling guiado por `dataProximoConcurso`, sem calendário fixo (D17).
- [ ] Ingestão repetida é idempotente (o mesmo concurso não duplica).
- [ ] `source`/`fetchedAt` presentes em 100% dos registros.

### C2 — Páginas de resultado (latest, histórico, concurso)
- `/`, `/mega-sena`, `/mega-sena/historico[/pagina/n]`, `/mega-sena/concurso/[n]`, com componentes do docs/02 §4.4 e plano do docs/03.
- SEO: metadata, canonical, sitemap, robots, JSON-LD e breadcrumbs.

**Aceite**
- [ ] Os dados exibidos batem com o repositório (teste E2E com concurso real fixo).
- [ ] Novo concurso ingerido aparece em ≤ 2 min (+ duração da ingestão), sem redeploy (revalidação por tempo, D24).
- [ ] Lighthouse mobile: Perf ≥ 90, SEO = 100, A11y ≥ 95. CLS < 0,1. LCP < 2,5 s (4G simulado).
- [ ] Axe: 0 violações serious/critical. Navegação completa por teclado. Dezenas lidas corretamente por leitor de tela (rótulos do docs/02).
- [ ] Sitemap contém todos os concursos. Página de concurso inexistente retorna 404 real.
- [ ] Layout ok de 320 px a 1440 px.

### C3 — Conferidor individual
- `rules.validateBet` / `rules.checkBet` e combinatória genérica.
- UI: seleção por volante clicável **e** digitação. Escolha do concurso (padrão: último).

**Aceite**
- [ ] Cobertura ≥ 95% em `src/lotteries/**`. Todos os casos de referência do docs/07 §14, **já com as correções do docs/00 §12**, passam (apostas reais × resultados oficiais).
- [ ] Testes de propriedade: `check` é determinística, `acertos ≤ min(n, 6)`, a soma dos jogos por número de acertos bate com `C(n,6)`, e o **cálculo analítico é igual ao `expandBet`** (oráculo) para n ≤ 12 (D14).
- [ ] Desdobramento conferido manualmente pelo adm-eng para n = 7, 10, 15 e máximo.
- [ ] Validação de entrada: dezenas fora de 1–60, repetidas ou em quantidade inválida geram mensagem acessível (`aria-live`).
- [ ] **Teste sentinela (A2 do docs/08 e docs/04 §2.5)**, obrigatório:
  - entradas: (a) **acesso direto** a `/mega-sena/conferir`; (b) **vindo de página informativa** (via CTA e via menu), inclusive com o ponto de inserção de anúncio ativo num build de teste; (c) voltar/avançar;
  - apostas: individual por volante, digitada e com **erro de validação**;
  - observação: rede de **todos os destinos** (GET/POST, beacon, imagens, relatórios CSP), navegações, URL/query/hash, console, cookies, local/sessionStorage, IndexedDB, cache/service worker e logs de Next.js/Traefik/Coolify.
  - Nenhum valor sentinela pode aparecer. `GET /api/resultados` só leva modalidade e concurso.
- [ ] Revisão de código do conferidor: sem Server Actions, sem submit, sem `fetch` de aposta, sem SDK de replay/telemetria, sem captura de erro com estado e sem serialização da aposta em props de servidor.
- [ ] Nenhum script de terceiro carregado em `/mega-sena/conferir`. CSP enforced com nonce na resposta final (D21). Página do conferidor chega por documento novo (teste de isolamento do C0 reexecutado).
- [ ] Funciona com JS no cliente. Sem JS, a página mostra resultado e instrução, sem quebrar.

### C4 — Conferidor múltiplo e teimosinha
- Entrada em lote (colar texto, ler `.txt/.csv` via `FileReader`), intervalo de concursos e resumo agregado.

**Aceite**
- [ ] Parser tolerante (separadores `,` `;` espaço `-`, linhas vazias) com erros apontando a linha.
- [ ] 1.000 apostas × 10 concursos em < 1 s num celular médio (medido). Se não atingir, mover para Web Worker.
- [ ] O arquivo é lido localmente: teste de rede sem upload. Limites de 1 MB e 5.000 linhas aplicados, com conteúdo descartado da memória ao concluir ou sair.
- [ ] **Teste sentinela** (mesmo roteiro do C3) repetido com **lote colado** e **importação `.csv/.txt`**, inclusive com arquivo inválido.
- [ ] Resultados batem com o conferidor individual aposta a aposta (teste de equivalência).

### C5 — Endurecimento e lançamento do MVP
- Headers de segurança e CSP (docs/04), páginas legais, monitoramento, backup verificado (restore testado), revisão final do auditor-seg.
- Slots de anúncio **reservados** (sem AdSense ativo até a aprovação da conta).

**Aceite**
- [ ] Checklist do docs/04 100% atendido e sem achados altos do auditor-seg (revisão final sobre a implementação real).
- [ ] **Teste sentinela completo (A2)** reexecutado no build de produção, cobrindo individual, lote, CSV e erro, por acesso direto e vindo de página informativa, com observação de rede, URL, console, storage e logs de app/proxy. Repetir a cada mudança de dependência, layout, anúncio, CMP, observabilidade, CSP ou navegação. Sem essa evidência, o site **não** publica o selo "100% no navegador" como garantia verificada.
- [ ] **CSP e anúncios (M6)**: classe ferramentas enforced. Classe informativa com a política base enforced. Hosts de AdSense/CMP mapeados a partir dos recursos reais em `Report-Only`, sem copiar a política do GPT.
- [ ] **Gate de anúncios (M6)**, separado do go-live: o AdSense só é ativado após Política de Privacidade verdadeira publicada, mapeamento de cookies e bases legais, fluxo de recusa/revogação testado, consentimento regional (CMP certificada/TCF para EEE/Reino Unido/Suíça), revisão jurídica e novo teste sentinela com anúncios ativos.
- [ ] **Plataforma (M5) e cadeia de suprimentos (B6)** reverificadas no ambiente de produção final. `npm audit` sem achados altos/críticos abertos.
- [ ] **Snapshot (M2)**: restore de backup criptografado testado de novo em ambiente limpo.
- [ ] Restore do backup testado em ambiente limpo.
- [ ] Alerta disparado ao simular ingestão atrasada.
- [ ] Aprovação do manager para o go-live.

### C6+ — Novas modalidades (um ciclo cada)
Ordem sugerida (popularidade e complexidade crescente da regra):
1. **Lotofácil**, 2. **Quina**, 3. **Lotomania** (0 acertos premia), 4. **Dia de Sorte** (mês), 5. **Dupla Sena** (2 sorteios), 6. **Timemania** (time; exige a lista oficial dos 80 times), 7. **+Milionária** (trevos), 8. **Super Sete** (colunas; confirmar preço), 9. **Loteca** (jogos), 10. **Federal** (primeiro só resultados; conferência por proximidade depois).

Cada ciclo de modalidade começa confirmando as pendências daquela modalidade listadas no docs/00 §12.

**Aceite por modalidade:** os mesmos critérios de C1 a C4 aplicados ao módulo, mais a regra especial coberta por testes com concursos reais e nenhuma alteração em páginas genéricas além do registro (prova da modularidade).

### Pós-MVP (backlog)
AdSense ativo com CMP (após o gate de anúncios do C5). Estatísticas (frequência, atrasos) com possível migração para SQLite. PWA e cache offline **dos resultados** (nunca de apostas). Página "próximos sorteios".

**Fora do escopo aprovado (M7 do docs/08):** compartilhamento de aposta por URL, inclusive por fragmento `#`. Só voltaria com nova decisão de privacidade e revisão formal do auditor-seg.

## 3. Validações transversais (todo ciclo)
- **Dados**: nenhum valor fictício em produção. Fixtures só com concursos reais e com a URL de origem anotada.
- **Revisão**: todo PR com regra de conferência é revisado pelo adm-eng. Mudanças de rede, headers ou storage são revisadas pelo auditor-seg. UI é revisada pelo adm-design.
- **Definition of Done**: pipeline verde, critérios do ciclo marcados neste documento, docs atualizados e changelog. Checklist de segurança do docs/04 §7 aplicado aos itens do ciclo.

## 4. Dependências entre papéis
| Ciclo | Bloqueado por |
|-------|---------------|
| C0 | aval do manager para scaffold e instalação de dependências; D21/D22 registradas (✔); docs/02 ajustado conforme docs/00 §13 (recomendado antes do scaffold) |
| C1 | docs/01 corrigido (B4 do docs/08) e aprovado pelo adm-eng; gate de acesso pela VPS aprovado pelo manager |
| C2 | docs/02 (componentes e tokens) e docs/03 (plano do front) |
| C3/C4 | docs/07 corrigido (B3 do docs/08 + docs/00 §12) e aprovado pelo adm-eng; docs/03 corrigido (B1) |
| C5 | docs/04 (checklist de segurança §7) e revisão formal do auditor-seg |
