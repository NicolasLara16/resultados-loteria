# 31 — P1 (alcance à CAIXA a partir da VPS) + Google Search Console (Fase 05, M2)

> Responsável: **op-logica** · 2026-12-10 · Para o DONO executar. **Nada é automatizado pelo op-logica** (nenhum GET pelo worker/scripts). O P1 é **UM único GET** executado **só pelo dono** da VPS, com as mesmas restrições da regra 7 da equipe e do D69 (parada em anti-bot). O Search Console é **pós-go-live** (NUNCA na homologação).

## 1. TESTE P1 — alcance da VPS à CAIXA

### 1.1 URL a usar (a mais leve já verificada)

As fontes oficiais usadas pela V2 (`docs/13` "V2 fidedignidade", 23/11/2026, commit `c41235c`) foram as 5 páginas `https://loterias.caixa.gov.br/Paginas/{Mega-Sena,Lotofacil,Quina,Lotomania}.aspx` e `regras-sorteios.aspx`. A mais leve (menor corpo confirmado na V1, docs/07 §15) é **Lotomania.aspx** (76.752 bytes):

```
https://loterias.caixa.gov.br/Paginas/Lotomania.aspx
```

### 1.2 Comando exato (o DONO executa na VPS, via SSH)

```sh
curl -sS \
  --max-time 10 \
  --max-filesize 1048576 \
  --user-agent 'portal-loterias-ingest/1' \
  -H 'Accept: text/html' \
  --dump-header /tmp/p1-headers.txt \
  -o /tmp/p1-body.html \
  -w 'HTTP_CODE=%{http_code} SIZE=%{size_download} TIME=%{time_total}s IP=%{remote_ip}\n' \
  'https://loterias.caixa.gov.br/Paginas/Lotomania.aspx'
```

- **UM único GET. Sem cookies. UA genérico. Timeout 10 s. Limite 1 MB.**
- Corpo salvo em `/tmp/p1-body.html` (FORA do repositório) e **descartado depois** (`rm /tmp/p1-body.html /tmp/p1-headers.txt`).
- **NUNCA repetir em laço. NUNCA testar carga contra a CAIXA.**

### 1.3 Como interpretar o resultado

| HTTP | O que significa | Ação |
|---|---|---|
| **200** com corpo HTML esperado (contém "Lotomania" ou similar) | A VPS alcança a CAIXA sem bloqueio | ✅ P1 OK; registrar e seguir |
| **403** / captcha / ShieldSquare no corpo | Anti-bot bloqueou a origem | **PARAR (D69)**. Não repetir. Registrar e acionar plano B (docs/17 §6: proxy/alternativa — decidir com o dono; **não implementar agora**) |
| **302/301** | Redirect (a página redireciona; V1 registrou) | **NÃO seguir** (regra 7/M1). Registrar e reportar |
| **Timeout / DNS / TLS error** | Problema de rede na VPS | Diagnosticar: `dig loterias.caixa.gov.br`, `curl -v` sem `-s`, verificar firewall de SAÍDA |

### 1.4 Modelo para registrar o resultado

```
P1 — data: <data>
IP de saída: <curl ifconfig.me ou similar — o dono confere>
URL: https://loterias.caixa.gov.br/Paginas/Lotomania.aspx
HTTP: <código>
Tempo: <segundos>
Headers relevantes: Server, Content-Type, Content-Length, cf-ray (se houver)
Cookies: NENHUM enviado
UA: portal-loterias-ingest/1
Corpo salvo em: /tmp/p1-body.html (descartado após a conferência)
Resultado: OK / BLOQUEADO (403/captcha) / REDIRECT / TIMEOUT
```

**Se OK:** o P1 está fechado; o ingest-worker pode operar da VPS. **Se BLOQUEADO:** reportar ao manager; o plano B é decisão do dono (docs/17 §6).

## 2. Google Search Console (go-live — NUNCA na homologação)

> Referência: docs/23 (cache), docs/21 §9 (checklist), docs/26 §5 (sem dependência exclusiva). **Regra: NÃO verificar nem enviar sitemap na homologação** (SITE_ENV=staging tem noindex em todas as respostas e sitemap 404 — docs/21 §10).

### 2.1 Pré-condições (go-live efetivo)

- [ ] `SITE_ENV` **VAZIO** (não `staging`) no deploy de produção (D72; docs/21 §9 item 2)
- [ ] `SITE_URL` = domínio canônico real (D62)
- [ ] X-Robots-Tag **SEM** `noindex` (verificar `curl -I` — docs/23 §5)
- [ ] `robots.txt` com `Sitemap: <url>` (docs/21 §9)
- [ ] `/sitemap.xml` retorna 200 com conteúdo (não 404)
- [ ] CDN ativa e checklist docs/21 §9 completo

### 2.2 Adicionar propriedade no Search Console

1. Acessar <https://search.google.com/search-console> (conta Google do dono).
2. **Add Property** → escolher:
   - **Domain** (recomendado): cobre todos os subdomínios; verificar por **DNS TXT** (a Google fornece o registro TXT; adicionar no DNS do domínio — o Cloudflare faz isso em Settings → DNS).
   - **URL prefix**: só o URL exato; verificar por meta tag, HTML file ou DNS TXT.
3. **Verificação**: seguir a instrução da Google (DNS TXT é a mais simples com Cloudflare — o dono copia o registro TXT no painel).

### 2.3 Enviar o sitemap

1. Search Console → **Sitemaps** → Enter `https://<dominio>/sitemap.xml` → Submit.
2. O sitemap é gerado pelo Next (`src/app/sitemap.ts`, `revalidate = 3600`, D24) e lista as modalidades habilitadas com dado real (D35) + editoriais publicadas (D65).
3. **Verificar no código:** `src/app/robots.ts` emite `Sitemap: <SITE_URL>/sitemap.xml` e `Disallow: /api/`.

### 2.4 Inspecionar URLs

1. Search Console → **URL Inspection** → digitar `https://<dominio>/mega-sena`.
2. Conferir: indexável, canonical correto, sem noindex.
3. **Coverage**: acompanhar nos dias seguintes (o Google indexa progressivamente).

### 2.5 O que NÃO fazer

- NÃO enviar sitemap da homologação (noindex + sitemap 404 = o Google rejeita e pode penalizar).
- NÃO usar a propriedade de homologação para nada (nem monitorar).
- NÃO forçar indexação de páginas `unavailable`/`parcial` (sem rateio, D28/D9).
