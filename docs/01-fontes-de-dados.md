# 01 — Fontes de dados: resultados das Loterias CAIXA

> Responsável: **op-logica** · Revisão/verificação: **11–12/11/2026**, via `curl` real deste ambiente.
> Princípio: **nunca inventar resultado**; toda informação abaixo foi testada ou está explicitamente marcada como "não verificado".

---

## 1. Fonte primária (recomendada): API do Portal de Loterias da CAIXA

A CAIXA expõe a mesma API que o próprio portal usa, **sem exigir chave/token**.

### Endpoints

| Método | URL | Retorno | Verificado |
|---|---|---|---|
| GET | `https://servicebus2.caixa.gov.br/portaldeloterias/api/{modalidade}` | Último concurso | ✅ (megasena, quina, lotomania, duplasena) |
| GET | `https://servicebus2.caixa.gov.br/portaldeloterias/api/{modalidade}/{concurso}` | Concurso específico | ✅ (`megasena/3084`, `lotofacil/3826`) |
| GET | `https://servicebus3.caixa.gov.br/portaldeloterias/api/{modalidade}/{concurso}` | Mesma API (host alternativo) | ✅ |
| GET | `https://servicebus3.caixa.gov.br/portaldeloterias/api/resultados/download?modalidade={Nome}` | **XLSX do histórico completo** | ✅ (~230 KB p/ Mega-Sena) |

- `{modalidade}` (minúsculas, sem hífen): `megasena`, `lotofacil`, `quina`, `lotomania`, `duplasena`, `timemania`, `supersete`, `diadesorte`, `maismilionaria`, `federal`. Os identificadores foram confirmados pela lista oficial retornada pela API comunitária (mesmos controladores do portal); testados com sucesso neste ambiente: `megasena`, `lotofacil`, `quina`, `lotomania`, `duplasena`. Os demais seguem o mesmo padrão de controller (observado no payload de erro, que referencia `TimemaniaController`, `DiaDeSorteController`, `SuperSeteController`); **confirmar individualmente na implementação**.
- `{modalidade}` no download usa o **nome de exibição** (`Mega-Sena`, case-insensitive; Super Sete = `Super 7`, conforme JS oficial `download-resultados.js`).
- **Não existe** endpoint `/latest` nem `/api/{modalidade}` de listagem completa no host oficial: `/api/{modalidade}` sem número retorna só o último concurso (verificado).

### Exemplo real de payload (NÃO inventado)

`GET https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/3084` — observado em 12/11/2026 (HTTP 200, JSON):

```json
{
  "acumulado": false,
  "dataApuracao": "10/11/2026",
  "dataProximoConcurso": "12/11/2026",
  "dezenasSorteadasOrdemSorteio": ["37","14","31","06","22","30"],
  "listaDezenas": ["06","14","22","30","31","37"],
  "listaDezenasSegundoSorteio": null,
  "listaRateioPremio": [
    { "descricaoFaixa": "6 acertos", "faixa": 1, "numeroDeGanhadores": 1, "valorPremio": 3287949.91 },
    { "descricaoFaixa": "5 acertos", "faixa": 2, "numeroDeGanhadores": 29, "valorPremio": 28344.4 },
    { "descricaoFaixa": "4 acertos", "faixa": 3, "numeroDeGanhadores": 2264, "valorPremio": 518.66 }
  ],
  "listaMunicipioUFGanhadores": [ { "ganhadores": 1, "municipio": "ITURAMA", "uf": "MG", "posicao": 1 } ],
  "localSorteio": "ESPAÇO DA SORTE",
  "nomeMunicipioUFSorteio": "SÃO PAULO, SP",
  "nomeTimeCoracaoMesSorte": "\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000",
  "numero": 3084,
  "numeroConcursoAnterior": 3083,
  "numeroConcursoProximo": 3085,
  "tipoJogo": "MEGA_SENA",
  "valorArrecadado": 26815890.0,
  "valorAcumuladoConcursoEspecial": 149816278.71,
  "valorEstimadoProximoConcurso": 20000000.0
}
```

**Campos-chave para ingestão** (comum a todas as modalidades):

| Campo | Uso |
|---|---|
| `numero` | nº do concurso (chave única por modalidade) |
| `tipoJogo` | `MEGA_SENA`, `LOTOFACIL`, `QUINA`, `LOTOMANIA`, `DUPLA_SENA`, `TIMEMANIA`, `SUPER_SETE`, `DIA_DE_SORTE`, `MAISMILIONARIA`, `FEDERAL` |
| `listaDezenas` | dezenas sorteadas (ordem crescente, strings com 2 dígitos no payload; **convertidas para inteiros no adapter**, D13) |
| `dezenasSorteadasOrdemSorteio` | ordem física do sorteio (Mega/Lotofácil usam globos separados p/ 1ª e 2ª casas) |
| `listaDezenasSegundoSorteio` | **Dupla Sena**: 2º sorteio; `null` nas demais |
| `listaRateioPremio[]` | faixas (`faixa`, `descricaoFaixa`, `numeroDeGanhadores`, `valorPremio`) |
| `nomeTimeCoracaoMesSorte` | Timemania (time) / Dia de Sorte (mês); quando vazio vem como `\u0000`×16 — **normalizar para `null`/""** |
| `trevosSorteados` | **+Milionária**: trevos (campo presente no formato bruto; na +Milionária 405 vieram `[3,4]` via espelho comunitário) |
| `dataApuracao` | dd/MM/aaaa (converter para ISO na ingestão) |
| `listaMunicipioUFGanhadores[]` | cidades/UF ganhadoras |

Observações de formato:
- `dataApuracao`/`dataProximoConcurso` vêm em `dd/MM/aaaa`; um concurso pode ainda não ter próxima data (`""`).
- `nomeTimeCoracaoMesSorte` usa `\u0000` como "vazio" — tratar.
- Em concursos de contingência, campos podem vir `null` (ex.: `premiacaoContingencia`, `id`).

### CORS, headers e bot-protection (testado com curl, 12/11/2026)

- Respostas GET incluem **`Access-Control-Allow-Origin: *`** → leitura direta do navegador funciona para requests simples (sem headers customizados).
- O **preflight `OPTIONS` NÃO retorna `Access-Control-Allow-Origin`** → não enviar headers customizados (ex.: `Authorization`) nesta API; usar GET "simples".
- Proteção bot presente: cookies `__uzma/__uzmb/...` (ShieldSquare/Riskified) + CDN **Azion** (`X-Azion-*`), header `ShieldSquare-Response: 0`.
- Acessível com e sem header `User-Agent`; nenhum token necessário.
- **Rate limit:** não documentado; ~20 requisições em sequência nesta sessão não foram bloqueadas. Relatos em repositórios comunitários apontam bloqueio de IPs de datacenter/hosting (ex.: VPS) em algumas faixas — **não foi possível verificar daqui**. Mitigar com: polling de baixa frequência, cache, e fallback.

### Estabilidade e comportamento de erro (observado)

- Concurso inexistente/futuro → **HTTP 500** com body genérico (`"Ocorreu um erro inesperado."` + stack trace .NET) — tratar 500 como "concurso não disponível".
- Endpoint vazio de `supersete` retornou erro 500 de contingência (SharePoint) — a CAIXA usa fallback de contingência; em pane, o resultado pode sair tarde ou por outro canal.
- Serviço levemente instável historicamente (panes do portal da CAIXA) → **fallback obrigatório** (seção 3).

---

## 2. Download oficial do histórico (XLSX)

`GET https://servicebus3.caixa.gov.br/portaldeloterias/api/resultados/download?modalidade=Mega-Sena`

- Verificado: **HTTP 200**, `content-type: application/xlsx`, **230.640 bytes** (histórico completo da Mega-Sena).
- Case-insensitive; outros nomes por modalidade (`Super 7` p/ Super Sete; demais presumem-se `Lotofácil`, `Quina`... — **confirmar nomes por tela** do portal).
- Ideal para o **snapshot próprio versionado** (seção 4): um download por modalidade, parsing do XLSX, conversão para JSON normalizado gravado no **volume Docker** (`/app/data`, D16/D23).

## 3. Fontes alternativas / fallback (comunitárias)

### 3.1 `loteriascaixa-api.herokuapp.com` (open-source, MIT) — RECOMENDADA COMO FALLBACK

Repos: `guto-alves/loterias-api` (e espelhos, ex. `isaccanedo/loterias-api`). Java/Spring, banco com **histórico completo**.

| Endpoint | Retorno | Verificado |
|---|---|---|
| `GET /api` | lista de loterias suportadas | ✅ (lista oficial no erro 404) |
| `GET /api/{loteria}/latest` | último resultado | ✅ 10/10 modalidades em 12/11/2026 |
| `GET /api/{loteria}/{concurso}` | concurso específico | ✅ |
| `GET /api/{loteria}` | **histórico completo** | (tamanho grande; usá-lo apenas p/ bootstrap inicial) |

IDs: `maismilionaria, megasena, lotofacil, quina, lotomania, timemania, duplasena, federal, diadesorte, supersete`.

- **Vantagens:** formato limpo e normalizado (`dezenas`, `premiacoes[]`, `trevos[]`, `timeCoracao`, `mesSorte`, `concursoEspecial`), `Access-Control-Allow-Origin: *` (verificado), doc Swagger (`/swagger-ui`), licença **MIT**, latência ~0,6 s.
- **Payload real (megasena/latest, 12/11/2026, excerto):**

```json
{"loteria":"megasena","concurso":3084,"data":"10/11/2026","concursoEspecial":false,
 "dezenas":["06","14","22","30","31","37"],
 "premiacoes":[{"descricao":"6 acertos","faixa":1,"ganhadores":1,"valorPremio":3287949.91}],
 "acumulou":false,"proximoConcurso":3085,"dataProximoConcurso":"12/11/2026"}
```

- **Riscos:** hospedagem Heroku **paga mantida por 1 desenvolvedor** (doação explícita no README) — pode sumir sem aviso; latência de atualização ligada ao site da CAIXA (mesma janela); limite de dados não documentado.
- **Licença/ToU:** código MIT; dados provenientes da CAIXA (mesma natureza pública). 

### 3.2 `api.guidi.dev.br` (open-source, GPL-3)

`GET https://api.guidi.dev.br/loteria/{loteria}/{concurso|ultimo}` — C#/.NET, formato **idêntico ao bruto da CAIXA**.

- Verificado ✅ (`megasena/ultimo`, `lotofacil/ultimo` em 12/11/2026; ~1,1 s).
- README do autor: atualização no momento em que a CAIXA publica; **rate limit e aceitação apenas de IPs brasileiros** (não verificável daqui; nosso teste veio de IP brasileiro).
- **Riscos:** serviço pessoal (Digital Ocean), GPL-3 (irrelevante p/ consumo de API), pode bloquear VPS estrangeiro.
- **Uso recomendado:** 2º fallback da API oficial (payload bruto idêntico → mesmo parser).

### 3.3 `service.dadosabertosbr.com` (gustavonovaes/Loterias-Caixa-API)

- **Não acessível** a partir deste ambiente (falha de conexão/DNS, HTTP 000) em 12/11/2026. Manter apenas como opção documentada, sem garantia.

### 3.4 Serviços pagos (apiloterias.com.br, loteriaintegrada.com)

- Descartados: projeto exige custo zero e independência (R$ 10–30/mês, token obrigatório).

### Comparativo resumido

| Fonte | Confiabilidade | Latência atualiz. | Formato | Licença/ToU | Riscos |
|---|---|---|---|---|---|
| CAIXA oficial (servicebus2/3) | Alta (é a fonte) | ~30–90 min pós-sorteio (21h/11h) | JSON bruto | Dados públicos; site sujeito a ToU da CAIXA + bot-protection | Pode bloquear IP de datacenter (não verificado); erros 500 feios |
| CAIXA XLSX | Alta | Por upload do portal | XLSX | Idem | Sem histórico incremental automático |
| loteriascaixa-api.herokuapp | Média-alta | ~1–3 h pós-sorteio (empírico/não verificado) | JSON normalizado | MIT | Infra de 1 pessoa; Heroku pago |
| api.guidi.dev.br | Média | ~1–3 h (não verificado) | JSON bruto CAIXA | GPL-3 (API) | Rate-limit IP não-BR; serviço pessoal |

## 4. Estratégia recomendada (ingestão + cache + histórico) — alinhada ao `docs/00` (D13/D16/D17/D22/D23/D24)

1. **Snapshot próprio versionado (fonte de verdade do app):**
   - **No volume Docker** (`/app/data`): um `draws.json` + `meta.json` por modalidade. `meta.json` é o **manifesto de integridade** (D23): `sha256` do `draws.json`, `count`, `lastNumber`, `source`, `fetchedAt` e versão do schema; **validação também na leitura** (checksum, schema e consistência). Escrita: um escritor por modalidade (lockfile exclusivo com expiração), arquivo temporário + `rename` no mesmo filesystem, volume com dono `node` (dirs `0750`, arquivos `0640`). **O servidor NÃO faz commit em git** (D16) — isso exigiria credencial de escrita na VPS (risco, docs/04 §6). Durabilidade: backup externo criptografado da pasta `data/` (tarefa Coolify) + rebackfill via XLSX oficial; validação na leitura falha fechada em caso de divergência (D23).
   - Carga inicial via **XLSX oficial** (§2, uma requisição por modalidade em vez de milhares de chamadas); concursos novos via API (§3.1 do docs/00). Conversão para JSON normalizado com **dezenas como inteiros** (D13). O app **nunca** consulta a CAIXA no request-path do usuário.
2. **Ingestão somente por CLI agendada (D22):** tarefa agendada do Coolify executa `node scripts/ingest.mjs --mod=<modalidade>` dentro do container. **Não existe endpoint HTTP de ingestão nem de revalidação** (sem `INGEST_TOKEN`/`REVALIDATE_SECRET`). O job lê `dataProximoConcurso` do último concurso salvo (D17 — sem calendário fixo hardcoded, tabela da §5 é referência apenas): no dia indicado, janela ~20h (ou ~11h aos domingos), `GET /api/{modalidade}` a cada ~10 min, compara `numero` com o último snapshot; se novo, busca os concursos que faltam (`/api/{modalidade}/{n}`, espaçamento ≥ 1 s), valida (Zod) e grava no volume; fallback comunitário em caso de erro; HTTP 500 tratado como "concurso indisponível", não erro fatal.
3. **Ordem de consulta (backend):** CAIXA oficial (servicebus2 → servicebus3) → `loteriascaixa-api` → `guidi.dev.br`; nunca persistir apostas do usuário em nenhum caso (a conferência é 100% cliente).
4. **Cache/ISR por tempo (D24):** sem endpoint, a CLI não invalida o cache do servidor Next — **não há `revalidateTag`**. Revalidação por tempo: `revalidate=120` s (home, `/[loteria]` e histórico p.1), `600` s (páginas de concurso), `3600` s (resto). Regenerar só lê JSON local (custo desprezível); um concurso novo aparece em até ~2 min após a ingestão, com resposta possivelmente stale dentro da janela (ver N1 do docs/08: exibir `fetchedAt`/estado de atualização). Detalhes de renderização no `docs/00` §3.2.
5. **Rate limit/cortesia:** ≤ 1 req/min por modalidade fora da janela de sorteio; retries com backoff; sem scraping de HTML; hosts fixos em código (D11).

## 5. Agenda oficial de sorteios (verificada em `loterias.caixa.gov.br/Paginas/regras-sorteios.aspx`, 12/11/2026)

| Modalidade | Dias | Hora |
|---|---|---|
| Mega-Sena | ter, qui | a partir das 21h; dom a partir das 11h |
| Lotofácil | seg–sex | 21h; dom 11h |
| Quina | seg–sex | 21h; dom 11h |
| Lotomania | seg, qua, sex | 21h |
| Dupla Sena | seg, qua, sex | 21h |
| Timemania | ter, qui | 21h; dom 11h |
| Dia de Sorte | seg–sex | 21h; dom 11h |
| Super Sete | seg, qua, sex | 21h |
| +Milionária | qua, sex | 21h |
| Federal | qua | 20h; dom 11h |
| Loteca | semanal (futebol) | conforme cronograma mensal; apostas fecham sáb 14h |

**Janela de atualização prática:** resultados costumam publicar entre 21h30–22h30 (ou ~11h30–12h30 aos domingos). Cron sugerido: varredura a cada 10 min entre 21h30–23h (e 11h30–13h), com verificação por `numero` do concurso.

> ⚠️ **Calendário fixo ≠ agenda real (D17 do docs/00).** Esta tabela é **referência informativa apenas** e **não deve ser hardcoded**. Verificado via API em 12/11/2026: os concursos recentes da Mega-Sena caíram em **qua 04/11** (3081), **sex 06/11** (3082), **dom 08/11** (3083) e **ter 10/11/2026** (3084), com o próximo anunciado para **qui 12/11** — o que diverge da tabela fixa "ter/qui + dom". O **polling da ingestão usa `dataProximoConcurso`** do último concurso salvo na própria API (§4 item 2); a tabela serve só como fallback quando o campo não estiver disponível.

## 6. Termos de uso e compliance (resumo)

- Dados de resultados são **informação pública**; a conferência é computada **localmente no navegador** e **nada é enviado/gravado** no servidor (privacidade por design).
- Respeitar: uso moderado da API da CAIXA (sem scraping agressivo, sem repasse como se fosse serviço próprio); atribuição discreta "Fonte: Loterias CAIXA" com link para `loterias.caixa.gov.br`; disclaimer "resultados oficiais prevalecem sobre este site"; jogo responsável (link `caixa.gov.br/jogo-responsavel`); proibido ao <18 anos.
- APIs comunitárias: usar conforme licenças (MIT / GPL-3 — consumo de API não gera obrigação de copyleft, mas documentar crédito).

## 7. URLs consultadas (12/11/2026)

- https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena/3084
- https://servicebus2.caixa.gov.br/portaldeloterias/api/{megasena,quina,lotomania,duplasena}
- https://servicebus3.caixa.gov.br/portaldeloterias/api/megasena/3084
- https://servicebus3.caixa.gov.br/portaldeloterias/api/resultados/download?modalidade=Mega-Sena
- https://loteriascaixa-api.herokuapp.com/api/{megasena,maismilionaria,supersete,timemania,diadesorte,federal}/latest
- https://loteriascaixa-api.herokuapp.com/api/megasena/3084
- https://api.guidi.dev.br/loteria/{megasena,lotofacil}/ultimo
- https://loterias.caixa.gov.br/wps/portal/loterias/landing/{megasena,lotofacil,quina,lotomania,duplasena,timemania,supersete,loteca}
- https://loterias.caixa.gov.br/Paginas/regras-sorteios.aspx
- https://loterias.caixa.gov.br/Paginas/{Mega-Sena,Lotofacil,Quina,Lotomania,Dupla-Sena,Timemania,Dia-de-Sorte,Super-Sete,Mais-Milionaria,Federal,Loteca}.aspx
- https://loterias.caixa.gov.br/Style%20Library/json/params.txt (define host de download: servicebus3)
- https://github.com/guto-alves/loterias-api · https://github.com/isaccanedo/loterias-api · https://github.com/guidi/loteria_api
