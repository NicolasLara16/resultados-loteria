import { notFound } from 'next/navigation';

import { Container } from '@/components/layout/Container';
import { ModalitySubnav } from '@/components/lottery/ModalitySubnav';
import { formatBRLFromCents } from '@/components/lottery/format';
import { editorialCopy, isEditorialPublished } from '@/components/lottery/editorial-registry';
import { renderizarFaq, renderizarPagina } from '@/components/lottery/editorial-render';
import { getDrawService } from '@/lib/ui/draw-service';
import { JsonLd } from '@/lib/seo/json-ld';
import { breadcrumbJsonLd, faqPageJsonLd, webPageJsonLd } from '@/lib/seo/jsonld';
import { absoluteUrl, getSiteUrl, SITE_NAME } from '@/lib/seo/site';
import type { EditorialPage } from '@/lotteries/core/editorial';
import type { Draw, LotteryRules } from '@/lotteries/core/types';
import { combinations } from '@/lotteries/core/combinatorics';
import { getLottery, type LotteryModule } from '@/lotteries/core/registry';

export interface EditorialArticleProps {
  slug: string;
  page: Extract<
    EditorialPage,
    | 'como-jogar'
    | 'como-conferir'
    | 'regras-e-premiacao'
    | 'calendario-de-sorteios'
    | 'perguntas-frequentes'
  >;
}

/**
 * Página editorial (Etapa 4C/E; docs/19 §2.2, D59/D63/D65): renderiza a copy
 * validada da 4B com placeholders resolvidos, JSON-LD (WebPage + Breadcrumb;
 * FAQPage 1:1 no FAQ) e trilha VISÍVEL = itens do BreadcrumbList. Página
 * NÃO publicada (D65/HOLD) → 404 real.
 */
export async function EditorialArticle({ slug, page }: EditorialArticleProps) {
  const lottery: LotteryModule | undefined = getLottery(slug);
  if (!lottery || !isEditorialPublished(lottery.id, page)) notFound();

  const editorial = editorialCopy(lottery.id);
  if (!editorial) notFound();
  const rules = lottery.rules!;
  const base = getSiteUrl();
  const path = `/${slug}/${page}`;
  const url = absoluteUrl(path);
  const trilha = [
    { name: 'Início', url: absoluteUrl('/') },
    { name: lottery.name, url: absoluteUrl(`/${slug}`) },
    { name: ROTULO_PAGINA[page] ?? page, url: absoluteUrl(path) },
  ];

  // Calendário é híbrido (docs/19 §2.3 item 6): dinâmico REAL do snapshot.
  const dinamico = page === 'calendario-de-sorteios' ? await carregarDinamico(lottery.id) : null;
  const faq = page === 'perguntas-frequentes' ? renderizarFaq(editorial, rules) : null;
  const dados =
    faq !== null
      ? { titulo: faq.titulo, descricao: faq.descricao, secoes: [], palavras: 0, minimo: 0 }
      : renderizarPagina(editorial, page, rules);

  const jsonLd =
    base === ''
      ? null
      : faq !== null
        ? [
            faqPageJsonLd(faq.perguntas.map((p) => ({ question: p.pergunta, answer: p.resposta }))),
            breadcrumbJsonLd(trilha),
          ]
        : [
            webPageJsonLd({
              name: dados.titulo,
              url,
              description: dados.descricao,
              site: { name: SITE_NAME, url: base },
            }),
            breadcrumbJsonLd(trilha),
          ];

  return (
    <Container className="py-8 sm:py-12">
      {jsonLd !== null && <JsonLd node={jsonLd} />}
      {/* Trilha VISÍVEL = itens do BreadcrumbList (docs/18 §1.6). */}
      <nav aria-label="Trilha de navegação" className="text-sm text-text-muted">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D21: navegação de documento completo */}
        <a href="/" className="underline-offset-2 hover:underline">
          Início
        </a>{' '}
        /{' '}
        <a href={`/${slug}`} className="underline-offset-2 hover:underline">
          {lottery.name}
        </a>{' '}
        / <span aria-current="page">{ROTULO_PAGINA[page] ?? page}</span>
      </nav>

      <article className="mt-4 max-w-3xl">
        <h1 className="text-2xl font-bold sm:text-3xl">{dados.titulo}</h1>
        <p className="mt-2 text-sm text-text-muted">{dados.descricao}</p>

        {faq !== null ? (
          <section className="mt-6">
            <dl className="space-y-4">
              {faq.perguntas.map((p, i) => (
                <div key={i} className="rounded-xl border border-border bg-surface p-4">
                  <dt className="font-semibold text-text">{p.pergunta}</dt>
                  <dd className="mt-1 text-sm text-text-muted">{p.resposta}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : (
          dados.secoes.map((secao, i) => (
            <section key={i} className="mt-6">
              <h2 className="text-lg font-semibold">{secao.titulo}</h2>
              <div className="mt-2 space-y-3">
                {secao.blocos.map((bloco, bi) => {
                  if (bloco.tipo === 'paragrafo') {
                    return (
                      <p key={bi} className="text-sm leading-relaxed text-text">
                        {bloco.texto}
                      </p>
                    );
                  }
                  if (bloco.tipo === 'lista') {
                    return (
                      <ul key={bi} className="list-disc space-y-1 pl-5 text-sm text-text">
                        {(bloco.itens ?? []).map((item, ii) => (
                          <li key={ii}>{item}</li>
                        ))}
                      </ul>
                    );
                  }
                  if (bloco.tipo === 'tabela-faixas') {
                    return <TabelaFaixas key={bi} rules={rules} />;
                  }
                  if (bloco.tipo === 'tabela-apostas') {
                    return <TabelaApostas key={bi} rules={rules} />;
                  }
                  if (bloco.tipo === 'proximo-concurso') {
                    return <DinamicoCalendario key={bi} dinamico={dinamico} />;
                  }
                  // exemplo-conferencia: CTA para o conferidor com o concurso
                  // real em exibição (nada de aposta inventada).
                  return (
                    <p key={bi} className="text-sm text-text-muted">
                      Abra o conferidor desta modalidade e compare os números com o resultado
                      oficial em exibição — a conferência roda 100% no seu navegador.
                    </p>
                  );
                })}
              </div>
            </section>
          ))
        )}

        {/* CTA D21: cruza root layout — documento completo. */}
        <p className="mt-8">
          <a
            href={`/${slug}/conferir`}
            className="inline-flex min-h-11 items-center rounded-xl bg-action px-4 py-2 text-sm font-semibold text-on-action no-underline hover:brightness-110"
          >
            Abrir conferidor da {lottery.name}
          </a>
        </p>
      </article>

      <div className="mt-10 border-t border-border pt-6">
        <ModalitySubnav slug={slug} name={lottery.name} activePath={path} />
      </div>
    </Container>
  );
}

export const ROTULO_PAGINA: Record<string, string> = {
  'como-jogar': 'Como jogar',
  'como-conferir': 'Como conferir',
  'regras-e-premiacao': 'Regras e premiação',
  'calendario-de-sorteios': 'Calendário de sorteios',
  'perguntas-frequentes': 'Perguntas frequentes',
};

/** Faixas premiáveis de `rules` — SEM valores (D9: só o rateio oficial os traz). */
function TabelaFaixas({ rules }: { rules: LotteryRules }) {
  return (
    <table className="w-full max-w-xl text-left text-sm">
      <caption className="sr-only">Faixas de premiação da modalidade</caption>
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className="py-2 pr-2 font-semibold">
            Faixa
          </th>
          <th scope="col" className="py-2 font-semibold">
            Acertos de dezenas
          </th>
        </tr>
      </thead>
      <tbody>
        {rules.prizeTiers.map((t) => (
          <tr key={t.tier} className="border-b border-border/60">
            <th scope="row" className="py-2 pr-2 font-medium">
              {t.label}
            </th>
            <td className="py-2 tabular-nums">
              {t.kind === 'hits' ? `${t.hits} dezena(s)` : 'extra oficial'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Tabela de apostas múltiplas calculada de `rules` (docs/19 §2.3 item 3). */
function TabelaApostas({ rules }: { rules: LotteryRules }) {
  if (rules.pick.max === rules.pick.min) {
    // Aposta fixa (Lotomania/Timemania): sem aposta múltipla de dezenas.
    return (
      <p className="text-sm text-text-muted">
        A aposta desta modalidade tem quantidade fixa de dezenas ({rules.pick.min}); a variação de
        jogos é feita pelos recursos oficiais da própria modalidade, não pelo tamanho do volante.
      </p>
    );
  }
  const g = rules.pick.min;
  const linhas = Array.from({ length: rules.pick.max - rules.pick.min + 1 }, (_, i) => {
    const n = rules.pick.min + i;
    const jogos = combinations(n, g);
    return { n, jogos, preco: jogos * rules.price.value };
  });
  return (
    <table className="w-full max-w-xl text-left text-sm">
      <caption className="sr-only">Quantidade de jogos e valor da aposta por dezenas</caption>
      <thead>
        <tr className="border-b border-border">
          <th scope="col" className="py-2 pr-2 font-semibold">
            Dezenas marcadas
          </th>
          <th scope="col" className="py-2 pr-2 font-semibold">
            Jogos simples equivalentes
          </th>
          <th scope="col" className="py-2 font-semibold">
            Valor da aposta
          </th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => (
          <tr key={l.n} className="border-b border-border/60">
            <th scope="row" className="py-2 pr-2 font-medium tabular-nums">
              {l.n}
            </th>
            <td className="py-2 pr-2 tabular-nums">{l.jogos.toLocaleString('pt-BR')}</td>
            <td className="py-2 tabular-nums">{formatBRLFromCents(l.preco)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Bloco dinâmico REAL do calendário (docs/19 §2.3 item 6): nunca inventado. */
interface DinamicoCalendario {
  proximo: { contest: number; drawDate: string; estimate: string | null } | null;
  ultimos: { contest: number; drawDate: string }[];
}

async function carregarDinamico(id: Draw['lottery']): Promise<DinamicoCalendario> {
  const service = getDrawService();
  const estado = await service.getLatest(id);
  if (estado.state !== 'ok' && estado.state !== 'stale') {
    return { proximo: null, ultimos: [] };
  }
  const draw = estado.data;
  const pagina = await service.listRange(id, 1);
  const ultimos =
    pagina.state === 'ok' || pagina.state === 'stale'
      ? pagina.data.items.slice(0, 5).map((i) => ({ contest: i.contest, drawDate: i.drawDate }))
      : [];
  return {
    proximo:
      draw.nextContest !== undefined
        ? {
            contest: draw.nextContest,
            drawDate: draw.nextDrawDate ?? '',
            estimate:
              draw.nextEstimateCents !== undefined
                ? formatBRLFromCents(draw.nextEstimateCents)
                : null,
          }
        : null,
    ultimos,
  };
}

function DinamicoCalendario({ dinamico }: { dinamico: DinamicoCalendario | null }) {
  if (dinamico === null) return null;
  if (dinamico.proximo === null) {
    return (
      <p className="text-sm text-text-muted">
        Sem resultado oficial disponível no momento — os dados dinâmicos voltam quando o snapshot
        oficial for homologado.
      </p>
    );
  }
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      {dinamico.proximo.drawDate !== '' && (
        <p className="text-sm text-text">
          Próximo concurso previsto: <b>{dinamico.proximo.contest}</b>
          {dinamico.proximo.drawDate &&
            ` · ${dinamico.proximo.drawDate.split('-').reverse().join('/')}`}
          {dinamico.proximo.estimate && ` · estimativa ${dinamico.proximo.estimate}`}
        </p>
      )}
      {dinamico.ultimos.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-semibold text-text-muted">Últimos sorteios apurados:</p>
          <ul className="mt-1 text-sm text-text-muted">
            {dinamico.ultimos.map((u) => (
              <li key={u.contest}>
                Concurso {u.contest} · {u.drawDate.split('-').reverse().join('/')}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
