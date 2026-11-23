/**
 * Contrato do conteúdo editorial por modalidade (4B; docs/19 §2, docs/18
 * §8.1/§8.3, D63–D65).
 *
 * Cada modalidade terá `src/lotteries/<id>/editorial.ts`, que exporta um
 * objeto validado por `EditorialSchema` (redigido pelo adm-design). Regras:
 *
 * 1. **Nenhum número literal.** Todo dígito vem de um placeholder:
 *    - `{{fato:<factId>.<chave>}}`: valor de um fato VERIFICADO do registro
 *      V1 (`facts.ts` ↔ docs/07 §15);
 *    - `{{regra:<chave>}}`: valor de `rules.ts` (preço, dezenas, universo,
 *      sorteadas, data de verificação do preço).
 *    Dígito fora de placeholder = erro (vale também para títulos).
 * 2. **Fato só VERIFICADO e da mesma modalidade.** `factId` inexistente,
 *    BLOQUEADO, de outra modalidade ou com chave ausente = erro.
 * 3. **Afirmação sobre a CAIXA cita fonte.** Bloco `escopo: 'caixa'` (padrão)
 *    precisa referenciar ≥ 1 fato (placeholder ou `fatos`). Texto sobre o
 *    próprio portal (privacidade, como usar o conferidor) usa `escopo: 'portal'`.
 * 4. **Publicação DETERMINÍSTICA por página (X6/D65).** Não há flag manual:
 *    `published` é DERIVADO — sem erros, volume mínimo atingido (docs/19
 *    §2.3) e similaridade < 0,5 com a mesma página das outras modalidades
 *    (Jaccard de shingles de 5 palavras). Não publicada = 404 e fora do
 *    sitemap.
 *
 * Domínio puro (sem Next/React); a renderização HTML é do op-front.
 */

import { z } from 'zod';

import { getFact } from './facts';
import type { LotteryId, LotteryRules } from './types';

// --- Páginas (7 pilares: docs/19 §2.2, docs/18 §8.1) ------------------------

export const EDITORIAL_PAGES = [
  'hub',
  'concurso',
  'como-jogar',
  'como-conferir',
  'regras-e-premiacao',
  'calendario-de-sorteios',
  'perguntas-frequentes',
] as const;

export type EditorialPage = (typeof EDITORIAL_PAGES)[number];

/** Volume mínimo útil em palavras do texto RENDERIZADO (docs/19 §2.3). */
export const MIN_WORDS: Readonly<Record<EditorialPage, number>> = Object.freeze({
  hub: 150,
  concurso: 120,
  'como-jogar': 450,
  'como-conferir': 400,
  'regras-e-premiacao': 450,
  'calendario-de-sorteios': 350,
  'perguntas-frequentes': 450,
});

/** Limite de similaridade com a mesma página de outra modalidade (D65). */
export const MAX_SIMILARITY = 0.5;
/** Tamanho do shingle (palavras) para a similaridade (docs/18 §8.1). */
export const SHINGLE_SIZE = 5;
/** FAQ: mínimo de perguntas, máximo de comuns, mínimo de exclusivas (docs/19 §2.3 item 7). */
export const FAQ_RULES = Object.freeze({ min: 6, maxComuns: 2, minExclusivas: 5 });

// --- Schema ------------------------------------------------------------------

const Texto = z.string().trim().min(1).max(2000);
const FactIdSchema = z.string().regex(/^[A-Z]{2}-\d{2}$/, 'factId inválido (ex.: MS-02)');
const Escopo = z.enum(['caixa', 'portal']).default('caixa');

/** Blocos de texto (redigidos) e blocos ESTRUTURAIS (gerados de rules/snapshot, sem texto). */
export const BlocoSchema = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('paragrafo'),
    texto: Texto,
    fatos: z.array(FactIdSchema).default([]),
    escopo: Escopo,
  }),
  z.object({
    tipo: z.literal('lista'),
    itens: z.array(Texto).min(2).max(20),
    fatos: z.array(FactIdSchema).default([]),
    escopo: Escopo,
  }),
  /** Tabela de apostas múltiplas C(n, g) × preço, gerada de `rules` (docs/19 §2.3). */
  z.object({ tipo: z.literal('tabela-apostas') }),
  /** Tabela de faixas, gerada de `rules.prizeTiers`. */
  z.object({ tipo: z.literal('tabela-faixas') }),
  /** Próximo concurso + últimos sorteios reais do snapshot (X2: sem tabela de dias). */
  z.object({ tipo: z.literal('proximo-concurso') }),
  /** Exemplo de conferência com caso real (docs/07 §14), renderizado do snapshot/fixture. */
  z.object({ tipo: z.literal('exemplo-conferencia') }),
]);

export type Bloco = z.infer<typeof BlocoSchema>;

export const SecaoSchema = z.object({
  titulo: Texto,
  blocos: z.array(BlocoSchema).min(1),
});

export const PaginaSchema = z.object({
  titulo: Texto,
  descricao: Texto.max(155),
  secoes: z.array(SecaoSchema).min(1),
});

export const PerguntaSchema = z.object({
  pergunta: Texto,
  resposta: Texto,
  fatos: z.array(FactIdSchema).default([]),
  /** `true` = pergunta comum do portal (máx. 2); `false` = exclusiva da modalidade. */
  comum: z.boolean().default(false),
  escopo: Escopo,
});

export const FaqSchema = z.object({
  titulo: Texto,
  descricao: Texto.max(155),
  perguntas: z.array(PerguntaSchema).min(1),
});

export const EditorialSchema = z.object({
  lottery: z.enum([
    'megasena',
    'lotofacil',
    'quina',
    'lotomania',
    'duplasena',
    'timemania',
    'diadesorte',
    'supersete',
    'maismilionaria',
    'loteca',
    'federal',
  ]) satisfies z.ZodType<LotteryId>,
  paginas: z.object({
    hub: PaginaSchema.optional(),
    concurso: PaginaSchema.optional(),
    'como-jogar': PaginaSchema.optional(),
    'como-conferir': PaginaSchema.optional(),
    'regras-e-premiacao': PaginaSchema.optional(),
    'calendario-de-sorteios': PaginaSchema.optional(),
    'perguntas-frequentes': FaqSchema.optional(),
  }),
});

export type Editorial = z.infer<typeof EditorialSchema>;
export type EditorialInput = z.input<typeof EditorialSchema>;

// --- Placeholders e renderização --------------------------------------------

const PLACEHOLDER_RE = /\{\{\s*([a-z]+):([^}\s]+)\s*\}\}/g;

/** Chaves aceitas em `{{regra:<chave>}}` (fonte única: `rules.ts`, D42). */
export const RULE_KEYS = [
  'preco',
  'preco-desde',
  'dezenas-min',
  'dezenas-max',
  'universo-min',
  'universo-max',
  'sorteadas',
] as const;

function formatCents(cents: number): string {
  const [int, dec] = (cents / 100).toFixed(2).split('.');
  return `R$ ${int!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

function formatNumber(n: number, rules: LotteryRules): string {
  // Lotomania (universo 0–99): exibição com 2 dígitos ("00"), D13.
  return rules.universe.min === 0 ? String(n).padStart(2, '0') : String(n);
}

function ruleValue(key: string, rules: LotteryRules): string | undefined {
  switch (key) {
    case 'preco':
      return formatCents(rules.price.value);
    case 'preco-desde': {
      const [y, m, d] = rules.price.validFrom.split('-');
      return `${d}/${m}/${y}`;
    }
    case 'dezenas-min':
      return String(rules.pick.min);
    case 'dezenas-max':
      return String(rules.pick.max);
    case 'universo-min':
      return formatNumber(rules.universe.min, rules);
    case 'universo-max':
      return formatNumber(rules.universe.max, rules);
    case 'sorteadas':
      return String(rules.drawSize);
    default:
      return undefined;
  }
}

interface RenderResult {
  text: string;
  factIds: string[];
  errors: string[];
}

/**
 * Resolve os placeholders de um texto e aplica as regras 1 e 2. Nunca lança:
 * erros voltam na lista (o validador decide a publicação).
 */
export function renderText(raw: string, lottery: LotteryId, rules: LotteryRules): RenderResult {
  const errors: string[] = [];
  const factIds: string[] = [];
  const withoutPlaceholders = raw.replace(PLACEHOLDER_RE, ' ');
  if (/\{\{|\}\}/.test(withoutPlaceholders)) {
    errors.push(`placeholder malformado em "${raw.slice(0, 60)}"`);
  }
  if (/\d/.test(withoutPlaceholders)) {
    errors.push(`número literal fora de placeholder em "${raw.slice(0, 60)}"`);
  }
  const text = raw.replace(PLACEHOLDER_RE, (_m, kind: string, ref: string) => {
    if (kind === 'regra') {
      const value = ruleValue(ref, rules);
      if (value === undefined) {
        errors.push(`regra desconhecida: {{regra:${ref}}}`);
        return '';
      }
      return value;
    }
    if (kind === 'fato') {
      const [id, key] = ref.split('.');
      const problem = factProblem(id ?? '', lottery);
      if (problem) {
        errors.push(problem);
        return '';
      }
      factIds.push(id!);
      const value = key === undefined ? undefined : getFact(id!)?.values[key];
      if (value === undefined) {
        errors.push(`chave ausente no fato: {{fato:${ref}}}`);
        return '';
      }
      return value;
    }
    errors.push(`tipo de placeholder desconhecido: {{${kind}:${ref}}}`);
    return '';
  });
  return { text: text.replace(/\s+/g, ' ').trim(), factIds, errors };
}

/** Regra 2: o fato existe, é da modalidade e está VERIFICADO? */
function factProblem(id: string, lottery: LotteryId): string | null {
  const fact = getFact(id);
  if (!fact) return `factId inexistente: ${id}`;
  if (fact.lottery !== lottery) return `factId ${id} é de outra modalidade (${fact.lottery})`;
  if (fact.status !== 'VERIFICADO') return `factId ${id} está BLOQUEADO (D64)`;
  return null;
}

// --- Volume e similaridade ---------------------------------------------------

/** Palavras do texto renderizado (letras/números unicode). */
export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}](?:[\p{L}\p{N}'’-]|[.,](?=\p{N}))*/gu) ?? []).length;
}

function normalizeForShingles(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

/** Conjunto de shingles de `size` palavras. */
export function shingles(text: string, size = SHINGLE_SIZE): Set<string> {
  const words = normalizeForShingles(text);
  const out = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) {
    out.add(words.slice(i, i + size).join(' '));
  }
  return out;
}

/** Jaccard entre os shingles de dois textos (0 = nada em comum, 1 = iguais). */
export function similarity(a: string, b: string, size = SHINGLE_SIZE): number {
  const sa = shingles(a, size);
  const sb = shingles(b, size);
  if (sa.size === 0 && sb.size === 0) return 0;
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter += 1;
  return inter / (sa.size + sb.size - inter);
}

// --- Validação ---------------------------------------------------------------

export interface PageReport {
  lottery: LotteryId;
  page: EditorialPage;
  /** DERIVADO (X6/D65): sem erros, volume ok e similaridade < limite. */
  published: boolean;
  words: number;
  minWords: number;
  /** Fatos citados (placeholders + `fatos`), sem repetição. */
  factIds: string[];
  /** Texto renderizado completo (para similaridade e auditoria V2). */
  text: string;
  errors: string[];
}

function checkBlockSources(
  refs: string[],
  declared: string[],
  escopo: 'caixa' | 'portal',
  lottery: LotteryId,
  where: string,
  errors: string[],
): void {
  for (const id of declared) {
    const problem = factProblem(id, lottery);
    if (problem) errors.push(problem);
  }
  if (escopo === 'caixa' && refs.length === 0 && declared.length === 0) {
    errors.push(
      `${where}: afirmação sobre a CAIXA sem fato citado (use fatos/placeholder ou escopo 'portal')`,
    );
  }
}

function validatePage(
  lottery: LotteryId,
  page: EditorialPage,
  content: NonNullable<Editorial['paginas'][EditorialPage]>,
  rules: LotteryRules,
): PageReport {
  const errors: string[] = [];
  const facts = new Set<string>();
  const parts: string[] = [];
  const render = (raw: string): RenderResult => {
    const r = renderText(raw, lottery, rules);
    errors.push(...r.errors);
    r.factIds.forEach((id) => facts.add(id));
    parts.push(r.text);
    return r;
  };

  render(content.titulo);
  render(content.descricao);

  if ('perguntas' in content) {
    const comuns = content.perguntas.filter((p) => p.comum).length;
    const exclusivas = content.perguntas.length - comuns;
    if (content.perguntas.length < FAQ_RULES.min) {
      errors.push(`FAQ com ${content.perguntas.length} perguntas (mínimo ${FAQ_RULES.min})`);
    }
    if (comuns > FAQ_RULES.maxComuns) {
      errors.push(`FAQ com ${comuns} perguntas comuns (máximo ${FAQ_RULES.maxComuns})`);
    }
    if (exclusivas < FAQ_RULES.minExclusivas) {
      errors.push(`FAQ com ${exclusivas} perguntas exclusivas (mínimo ${FAQ_RULES.minExclusivas})`);
    }
    content.perguntas.forEach((p, i) => {
      const q = render(p.pergunta);
      const a = render(p.resposta);
      p.fatos.forEach((id) => facts.add(id));
      checkBlockSources(
        [...q.factIds, ...a.factIds],
        p.fatos,
        p.escopo,
        lottery,
        `pergunta ${i + 1}`,
        errors,
      );
    });
  } else {
    content.secoes.forEach((secao, si) => {
      render(secao.titulo);
      secao.blocos.forEach((bloco, bi) => {
        const where = `seção ${si + 1}, bloco ${bi + 1}`;
        if (bloco.tipo === 'paragrafo') {
          const r = render(bloco.texto);
          bloco.fatos.forEach((id) => facts.add(id));
          checkBlockSources(r.factIds, bloco.fatos, bloco.escopo, lottery, where, errors);
        } else if (bloco.tipo === 'lista') {
          const refs = bloco.itens.flatMap((item) => render(item).factIds);
          bloco.fatos.forEach((id) => facts.add(id));
          checkBlockSources(refs, bloco.fatos, bloco.escopo, lottery, where, errors);
        }
      });
    });
  }

  const text = parts.join(' ').trim();
  const words = countWords(text);
  const minWords = MIN_WORDS[page];
  if (words < minWords) {
    errors.push(`volume insuficiente: ${words} palavras (mínimo ${minWords}, docs/19 §2.3)`);
  }
  return {
    lottery,
    page,
    published: errors.length === 0,
    words,
    minWords,
    factIds: [...facts].sort(),
    text,
    errors: [...new Set(errors)],
  };
}

/**
 * Valida o editorial de UMA modalidade (schema + regras 1–3 + volume). Não
 * avalia similaridade (exige as outras modalidades: `evaluatePublication`).
 * Nunca lança: entrada inválida vira relatório com erros e nada publicado.
 */
export function validateEditorial(input: unknown, rules: LotteryRules): PageReport[] {
  const parsed = EditorialSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const msg = `schema: ${issue?.path.join('.') ?? ''} ${issue?.message ?? ''}`.trim();
    return EDITORIAL_PAGES.map((page) => ({
      lottery: rules.id,
      page,
      published: false,
      words: 0,
      minWords: MIN_WORDS[page],
      factIds: [],
      text: '',
      errors: [msg],
    }));
  }
  const editorial = parsed.data;
  if (editorial.lottery !== rules.id) {
    return EDITORIAL_PAGES.map((page) => ({
      lottery: rules.id,
      page,
      published: false,
      words: 0,
      minWords: MIN_WORDS[page],
      factIds: [],
      text: '',
      errors: [`editorial de ${editorial.lottery} validado com rules de ${rules.id}`],
    }));
  }
  const reports: PageReport[] = [];
  for (const page of EDITORIAL_PAGES) {
    const content = editorial.paginas[page];
    if (content === undefined) {
      reports.push({
        lottery: editorial.lottery,
        page,
        published: false,
        words: 0,
        minWords: MIN_WORDS[page],
        factIds: [],
        text: '',
        errors: ['página sem conteúdo'],
      });
      continue;
    }
    reports.push(validatePage(editorial.lottery, page, content, rules));
  }
  return reports;
}

/**
 * Decisão FINAL de publicação de todas as modalidades (X6/D65, determinística):
 * aplica a similaridade entre a MESMA página de modalidades diferentes. Uma
 * página só publica se não tiver erros E ficar abaixo de `MAX_SIMILARITY` com
 * todas as outras (as duas páginas parecidas demais deixam de publicar).
 */
export function evaluatePublication(
  entries: readonly { editorial: unknown; rules: LotteryRules }[],
): PageReport[] {
  const all = entries.flatMap(({ editorial, rules }) => validateEditorial(editorial, rules));
  for (const page of EDITORIAL_PAGES) {
    const same = all.filter((r) => r.page === page && r.text !== '');
    for (let i = 0; i < same.length; i++) {
      for (let j = i + 1; j < same.length; j++) {
        const a = same[i]!;
        const b = same[j]!;
        const sim = similarity(a.text, b.text);
        if (sim >= MAX_SIMILARITY) {
          const pct = sim.toFixed(2);
          a.errors.push(`similaridade ${pct} com ${b.lottery}/${page} (máximo ${MAX_SIMILARITY})`);
          b.errors.push(`similaridade ${pct} com ${a.lottery}/${page} (máximo ${MAX_SIMILARITY})`);
        }
      }
    }
  }
  for (const r of all) r.published = r.errors.length === 0;
  return all;
}
