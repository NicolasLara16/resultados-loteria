# 32 - Checklist de lançamento (Fase 05, onda 2, M2)

Consolida e REFERENCIA os checklists existentes — não duplica seus passos: docs/21 §9 (go-live consolidado, D72), docs/22 §9 (itens só-homologação), docs/29 (deploy Coolify do dono), docs/30 (Cloudflare/homologação/firewall), docs/31 (P1 + Search Console), docs/28 (carga k6), docs/24 (monitoramento), docs/25 (backup). Cada linha tem **como provar** e **quem** executa.

**Critério:** qualquer item marcado **CRÍTICO** pendente BLOQUEIA o lançamento. Itens sem marca são desejáveis, não bloqueantes. Nada é lançado sem o **gate final do dono** (última linha).

Fases: **H** = homologação (SITE_ENV=staging, noindex ativo) · **P** = publicação (go-live).

## 1. Homologação (fase H)

| [ ] | Item | Como provar | Quem | Ref. |
|---|---|---|---|---|
| [ ] | Deploy de homologação na VPS, **CRÍTICO**, sem tocar n8n/PostgreSQL | `docker ps` antes/depois: mesmos containers n8n/Postgres, mesmos estados; app do portal responde `/api/health` 200 | Dono | docs/29 §2/§4/§7 |
| [ ] | Homologação com **noindex** ativo (`SITE_ENV=staging`), **CRÍTICO** | `curl -I <homolog>/mega-sena` → `X-Robots-Tag: noindex, nofollow, noarchive`; `/robots.txt` com `Disallow: /` e sem `Sitemap`; `/sitemap.xml` → 404 | Dono | docs/21 §10, docs/29 §7 |
| [ ] | Homologação acessível sem domínio (tunnel temporário), não crítico | URL `*.trycloudflare.com` responde 200; NENHUMA URL de produção aponta para ela | Dono | docs/30 §1 |
| [ ] | Verificação prévia e pós da VPS (baseline de n8n/PostgreSQL) | baseline de §2 comparado ao pós-deploy §7 do docs/29 | Dono | docs/29 §2/§7 |
| [ ] | Carga na homologação (k6), não crítico na fase H | resumo JSON dos cenários com p95/erros nos aceites; STOP por CPU/RAM registrado | Dono (com apoio) | docs/28 §2/§4/§6 |
| [ ] | Revisão visual das páginas em homologação, não crítico | hub/concurso/histórico/conferidor/editoriais/institucionais abertos e conferidos no navegador | Dono | — |

## 2. Conteúdo legal e páginas (fase H → trava o P)

| [ ] | Item | Como provar | Quem | Ref. |
|---|---|---|---|---|
| [ ] | Marcadores `[PREENCHER PELO DONO]` **COMPLETOS nas 4 páginas**, **CRÍTICO** (contato e responsável) | `/sobre`, `/politica-de-privacidade`, `/termos-de-uso`, `/contato` SEM nenhum marcador visível; teste unitário de marcadores atualizado | Dono (conteúdo) | `src/app/__tests__/institucionais.test.tsx` |
| [ ] | **Revisão jurídica** da privacidade e dos termos, **CRÍTICO** | texto revisado/ajustado por responsável jurídico escolhido pelo dono; mapeamento de logs conforme docs/04 §3 | Dono | docs/04 §2.6/§3 |
| [ ] | Aviso de não vínculo com a CAIXA visível (rodapé em todas as páginas), **CRÍTICO** | rodapé: "Site independente, sem vínculo com a CAIXA" em qualquer página | Dono | `src/components/layout/Footer.tsx` |
| [ ] | Aviso +18 / jogo responsável no rodapé, **CRÍTICO** | rodapé: "vedadas a menores de 18 anos" | Dono | idem |
| [ ] | Fontes oficiais identificadas nas páginas de resultado, **CRÍTICO** | selo "Fonte oficial: CAIXA/XLSX" + data de coleta no hub e no concurso | Dono | `src/components/lottery/FallbackWarning.tsx` |
| [ ] | 404 com marca (todas as rotas) e 500 com marca, **CRÍTICO** | URL inexistente → página "Página não encontrada" do portal; falha forçada → página "Algo deu errado" (não a padrão do Next) | Dono | `src/app/global-not-found.tsx`, `src/app/error.tsx`, `src/app/global-error.tsx` |
| [ ] | Sem dados fictícios em nenhuma página, **CRÍTICO** | conferência manual: números conferem com o snapshot real; ingestão rejeita sortearia inválido (schema); D35 mantém modalidade sem dados fora das páginas indexáveis | Dono + testes | docs/22 §3, `src/app/__tests__/sitemap.test.ts` (D35) |
| [ ] | Anúncios INATIVOS (D66) e `NEXT_PUBLIC_ADSENSE_CLIENT` ausente, **CRÍTICO** | HTML sem `data-ad-` e sem script de terceiros; env não definida no ambiente | Dono | docs/21 §9 item 5, `tests/e2e/anuncios.spec.ts` |

## 3. SEO e indexação (fase P)

| [ ] | Item | Como provar | Quem | Ref. |
|---|---|---|---|---|
| [ ] | `SITE_ENV` **vazio/ausente** no ambiente de produção, **CRÍTICO** | `curl -I <prod>/mega-sena` SEM `X-Robots-Tag`; painel do Coolify sem a env | Dono | docs/21 §9 item 2, docs/22 §9 |
| [ ] | robots.txt de produção indexável, **CRÍTICO** | `/robots.txt` com `Allow: /`, `Disallow: /api/` e linha `Sitemap` | Dono | `src/app/robots.ts` |
| [ ] | Sitemap de produção completo e válido, **CRÍTICO** | `/sitemap.xml` 200 com `<urlset>`, modalidades com dados + institucionais; inspeção no navegador | Dono | `src/app/sitemap.ts`, docs/22 §5 |
| [ ] | Canonical absoluta via `SITE_URL` (nunca do Host), **CRÍTICO** | `<link rel="canonical">` de hub/concurso/institucionais aponta para o domínio de produção | Dono | docs/18 §1.1 (D62) |
| [ ] | OG/imagem por modalidade, não crítico | `og:image` do hub aponta para a imagem gerada (200) | Dono | `src/app/(informativo)/[loteria]/opengraph-image.tsx` |
| [ ] | Metadados por modalidade (título/descrição), não crítico | títulos/descrições conferidos no hub e concurso | Dono | `src/lib/seo/metadata.ts` |
| [ ] | Google Search Console: verificação e sitemap submetidos, **CRÍTICO para P** (SÓ depois do go-live, NUNCA na homologação) | propriedade verificada; sitemap processado sem erro | Dono | docs/31 §2 |

## 4. Infraestrutura e operação (fase P)

| [ ] | Item | Como provar | Quem | Ref. |
|---|---|---|---|---|
| [ ] | CDN implantada conforme D72 (obrigatória ao go-live), **CRÍTICO** | checklist integral do docs/21 §9 marcado, incluindo 2 réplicas e L2/L3/L5 repetidas atrás da CDN | Dono | docs/21 §9 (D72), docs/30 §2 |
| [ ] | Firewall Oracle: origem só via CDN; n8n/PostgreSQL intocados, **CRÍTICO** (sequência e reversão exatas no doc) | acesso direto à origem bloqueado (teste fora da CDN falha); containers n8n/Postgres nos mesmos estados | Dono | docs/30 §3 |
| [ ] | Monitoramento ativo, não crítico | monitor rodando e entregando payload; prova de entrega registrada | Dono | docs/24 |
| [ ] | Backup testado (restore), **CRÍTICO** | restore executado com as 4 modalidades habilitadas; par/hash conferidos | Dono | docs/25 |
| [ ] | Atualização automática (daemon/tick P1), **CRÍTICO** | concurso novo aparece em ≤ 10 min na janela, sem GET manual à CAIXA fora do worker | Dono | docs/17 §6, docs/22 §2, docs/31 §1 |
| [ ] | Carga (L2/L3/L5) atrás da CDN na VPS, **CRÍTICO** | resultados registrados e comparados a docs/18 §2.7 na tabela do docs/28 §6 | Dono | docs/21 §9 item 1, docs/28 §6 |

## 5. Qualidade (fase H/P)

| [ ] | Item | Como provar | Quem | Ref. |
|---|---|---|---|---|
| [ ] | Gates completos verdes no HEAD de lançamento (format/tsc/lint/vitest/Playwright/LHCI), **CRÍTICO** | saídas registradas no status do gate | op-front/adm-eng | docs/22 §6 |
| [ ] | Auditoria E8 (segurança) fechada, **CRÍTICO** | parecer do auditor-seg sem pendência crítica em aberto | auditor-seg | docs/13 |
| [ ] | Mobile e desktop verificados (2 projetos Playwright + LHCI mobile/desktop), não crítico | suites rodadas nos dois perfis | op-front | docs/22 §5, docs/18 §2.7 |
| [ ] | Release/GIT_SHA/BUILD_DATE visíveis no `/api/health`, não crítico | health exibe o SHA do HEAD de lançamento | Dono | `src/app/api/health`, docs/29 §7 |

## 6. Decisões e autorizações que só o DONO pode dar

Nenhum passo deste checklist autoriza o agente a executar algo na VPS/Coolify/Cloudflare/Oracle/GitHub/Google — o dono executa manualmente (docs/29-31 são manuais dele). Decisões exclusivas do dono:

1. **Autorizar o deploy de homologação** (criar o app no Coolify com `SITE_ENV=staging`; docs/29 §4) — nada é instalado sem essa ordem.
2. **Autorizar o deploy público definitivo** (go-live: `SITE_ENV` vazio, domínio ligado, CDN conforme D72) — item 7 do docs/21 §9; nenhum checklist verde publica sozinho.
3. **Autorizar alterações sensíveis na VPS/Cloudflare/Oracle** (firewall/iptables, DNS, túnel, réplicas, limites de recursos) — cada manual traz baseline e reversão exatamente para o dono decidir quando aplicar (docs/30 §2/§3).
4. **Autorizar qualquer item PAGO** — nenhum é previsto nesta fase: homologação usa túnel temporário gratuito (docs/30 §1) e a CDN/Cloudflare gratuita (docs/21 §1); registrar aqui qualquer exceção antes de contratar.
5. **Preencher os marcadores jurídicos** (responsável, contato, revisão jurídica) — conteúdo que o agente não inventa (docs/04 §3).
