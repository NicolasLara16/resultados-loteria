/**
 * Contratos do domínio de loterias (docs/00 §4, consolidado; docs/07 §13).
 *
 * Regras deste módulo (docs/06 §1):
 * - Domínio PURO: nada de React/Next e nada de `src/data/**` (verificado por lint
 *   via eslint-plugin-boundaries e no-restricted-imports).
 * - D13: dezenas são INTEIROS em todo o domínio (`"06"` → `6`, `"00"` → `0`).
 *   A formatação com 2 dígitos é responsabilidade exclusiva da UI.
 * - D15: extras (Time do Coração, Mês da Sorte) são normalizados para `id`
 *   numérico na ingestão; a conferência compara ids, nunca strings.
 * - D20: o conferidor NUNCA calcula prêmio a partir de percentuais; usa apenas
 *   o `prize` oficial do rateio do concurso.
 * - D14: conferência de aposta múltipla é analítica
 *   (`C(k,h) × C(n−k, d−h)`); `expandBet` só existe como oráculo de teste.
 */

/** Identificadores canônicos = slugs da API da CAIXA (docs/01 §1). */
export type LotteryId =
  | 'megasena'
  | 'lotofacil'
  | 'quina'
  | 'lotomania'
  | 'duplasena'
  | 'timemania'
  | 'diadesorte'
  | 'supersete'
  | 'maismilionaria'
  | 'loteca'
  | 'federal';

/** Slug de URL (com hífen), distinto do id canônico. Ex.: `mega-sena`. */
export type LotterySlug =
  | 'mega-sena'
  | 'lotofacil'
  | 'quina'
  | 'lotomania'
  | 'dupla-sena'
  | 'timemania'
  | 'dia-de-sorte'
  | 'super-sete'
  | 'mais-milionaria'
  | 'loteca'
  | 'federal';

/** Estado de apuração do concurso (docs/00 §3.1: rateio pode chegar depois). */
export type DrawStatus = 'parcial' | 'completo';

/** Origem e rastreabilidade do dado (P2; docs/00 §3.1 item 3). */
export interface DrawSource {
  kind: 'caixa-oficial' | 'fallback-comunitario' | 'xlsx-oficial';
  /** URL exata consultada (host da allowlist fixa em código, D11). */
  url: string;
  /** ISO 8601 COM fuso do momento da coleta (ex.: 2026-11-12T22:41:07-03:00). */
  fetchedAt: string;
  /** `true` só após reconciliação com a fonte oficial (fallback → oficial). */
  verifiedOfficial: boolean;
  /** Hex do sha256 do corpo HTTP bruto — audita o registro sem guardar o payload (docs/09 §0). */
  sha256?: string;
}

/** Uma faixa do rateio oficial de um concurso. */
export interface PrizeTier {
  /** Nº da faixa (Mega-Sena: 1 = Sena/6, 2 = Quina/5, 3 = Quadra/4). */
  tier: number;
  /** Texto oficial da faixa ("6 acertos"). */
  description: string;
  winners: number;
  /**
   * Valor oficial do rateio em CENTAVOS INTEIROS (D27): `valorPremio × 100`
   * no adapter (`Math.round`), formatado pela UI com BRL sobre `cents / 100`.
   * O conferidor nunca calcula prêmio por percentual (D20).
   */
  prizeCents: number;
}

/**
 * Resultado normalizado de um concurso (a fonte de verdade do app é o snapshot,
 * D16/D23). Derivado do payload oficial pelo `adapter` da modalidade.
 */
export interface DrawResult {
  lottery: LotteryId;
  /** Nº do concurso (chave única por modalidade). */
  contest: number;
  /** Data do sorteio, SOMENTE a data em `YYYY-MM-DD`, sem hora nem fuso (D27). */
  drawDate: string;
  /** Concurso especial (Mega da Virada, Independência, São João...). */
  special: boolean;
  /** Dezenas sorteadas, INTEIROS, ordem crescente (D13). */
  numbers: number[];
  /** Ordem física do sorteio (`dezenasSorteadasOrdemSorteio`). */
  drawOrder?: number[];
  /** Dupla Sena: dezenas do 2º sorteio (inteiros, crescente). */
  secondNumbers?: number[];
  /** Super Sete: 7 dígitos, a POSIÇÃO é a coluna (0–9 cada). */
  columns?: number[];
  /** +Milionária: trevos sorteados (1–6, inteiros, crescente). */
  trevos?: number[];
  /** Timemania: time sorteado; Dia de Sorte: mês sorteado (id 1–12, D15). */
  extra: { kind: 'team' | 'month'; id: number; label: string } | null;
  /** Rateio oficial do concurso (vazio enquanto `status = 'parcial'`, D20). */
  prizes: PrizeTier[];
  /** Concurso acumulou (primeira faixa). */
  accumulated: boolean;
  /** Nº anunciado do próximo concurso (`numeroConcursoProximo`, docs/09 §0). */
  nextContest?: number;
  /** Data anunciada do próximo sorteio, `YYYY-MM-DD` — guia o polling (D17). */
  nextDrawDate?: string;
  /** Estimativa oficial do próximo concurso, em CENTAVOS inteiros (D27). */
  nextEstimateCents?: number;
  /** Local do sorteio (`localSorteio`/`nomeMunicipioUFSorteio`, docs/09 §0). */
  location?: { place?: string; city?: string };
  /**
   * Cidades/UF ganhadoras (`listaMunicipioUFGanhadores`). Opcional: concursos
   * antigos podem não ter o dado (docs/09 §0).
   */
  winnerLocations?: { city: string; uf: string; winners: number }[];
  status: DrawStatus;
  source: DrawSource;
}

/** Alias do nome usado no fluxo de ingestão (docs/00 §3.1: modelo `Draw`). */
export type Draw = DrawResult;

/**
 * Aposta do usuário. Vive SOMENTE em memória no cliente (P1/D4): nunca vai a
 * URL, storage, logs, telemetria ou servidor.
 */
export interface Bet {
  /** Dezenas marcadas, INTEIROS, sem repetição, dentro do universo (D13). */
  numbers: number[];
  /** Super Sete: 1–3 dígitos por coluna (7 colunas de 0–9); usa `columns`. */
  columns?: number[][];
  /** +Milionária: trevos marcados (2–6 de 1–6, sem repetição). */
  trevos?: number[];
  /** Timemania: id do time; Dia de Sorte: mês (1–12) (D15). */
  extra?: number;
}

/** Erro de validação de aposta, com campo para mensagem na UI. */
export interface ValidationError {
  field: 'numbers' | 'columns' | 'trevos' | 'extra';
  message: string;
}

/**
 * Faixa premiável (docs/12 §1, D31): união `hits` (acertos de dezenas) e
 * `extra` (Time do Coração / Mês da Sorte). `tier` = `faixa` do
 * `listaRateioPremio` oficial (P16: fixado por fixture).
 */
export type TierRule =
  | {
      kind: 'hits';
      tier: number;
      /** Acertos de dezenas que premiam (Lotomania tem a faixa 0). */
      hits: number;
      /** Dupla Sena: sorteio da faixa. */
      draw?: 1 | 2;
      /** +Milionária: acertos de trevo aceitos na faixa (ex.: [2], [1], [0, 1]). */
      trevos?: readonly (0 | 1 | 2)[];
      /** Rótulo pt-BR estático da UI ("15 acertos", "Quina", "5 + 2 trevos"). */
      label: string;
    }
  | { kind: 'extra'; tier: number; label: string };

/** Um prêmio por faixa no resultado da conferência (docs/12 §1). */
export interface TierWin {
  tier: number;
  kind: 'hits' | 'extra';
  /** Acertos da faixa; `null` na faixa de extra. */
  hits: number | null;
  /** Dupla Sena: sorteio da faixa. */
  draw?: 1 | 2;
  /** +Milionária: trevos aceitos na faixa. */
  trevos?: readonly number[];
  label: string;
  /** Nº de prêmios da faixa (analítico D14; extra: `games` quando acerta, D33). */
  count: number;
  /** `prizeCents` oficial da faixa; `null` se em apuração (D9/D20). */
  unitPrizeCents: number | null;
}

/**
 * Resultado da conferência de UMA aposta contra UM concurso (analítica, D14).
 * Formato da Fase 02 (docs/09 §5.2) estendido para as 8 modalidades
 * (docs/12 §1): a UI destaca dezenas/trevos acertados e distingue rateio
 * oficial de "em apuração".
 */
export interface CheckOutcome {
  /** Nº de jogos simples equivalentes: C(n, g) × C(t, 2) na +Milionária; 1 na Lotomania/Timemania. */
  games: number;
  /** Acertos de dezenas no 1º (ou único) sorteio. */
  hits: number;
  /** Dezenas acertadas no 1º (ou único) sorteio, ordem crescente (destaque na UI). */
  matchedNumbers: number[];
  /** TODAS as faixas, na ordem de `prizeTiers` (count pode ser 0). */
  wins: TierWin[];
  /** `'em-apuracao'` quando `draw.status = 'parcial'` (D9). */
  prizeStatus: 'oficial' | 'em-apuracao';
  /** `Σ count × unitPrizeCents`; `null` se em apuração. Estimativa com aviso (D9). */
  estimatedTotalCents: number | null;
  /** Dupla Sena: SEMPRE os 2 sorteios (hits + matchedNumbers de cada). */
  perDraw?: { draw: 1 | 2; hits: number; matchedNumbers: number[] }[];
  /** +Milionária: trevos acertados (0–2). */
  hitsTrevos?: number;
  /** +Milionária: trevos acertados, ordem crescente. */
  matchedTrevos?: number[];
  /** Timemania/Dia de Sorte: acertou o extra (time/mês)? (D33). */
  hitExtra?: boolean;
}

/**
 * Schema de validação do payload oficial, sob forma ESTRUTURAL: qualquer
 * validador com `safeParse` compatível serve (o Zod, quando instalado no
 * projeto, satisfaz esta interface sem mudança de código).
 */
export interface PayloadSchema<TData = unknown> {
  safeParse(input: unknown): { success: true; data: TData } | { success: false; error: unknown };
}

/** Contrato estático de regras de uma modalidade (docs/07: preços e faixas). */
export interface LotteryRules {
  id: LotteryId;
  /** Universo de dezenas numéricas. Super Sete/Loteca/Federal usam variantes
   * próprias (`columns`, palpite 1/X/2 e bilhete) e modelam `universe` com
   * limites técnicos do campo numérico correspondente. */
  universe: { min: number; max: number };
  /** Dezenas marcadas por jogo simples (ex.: Mega 6–20; Lotomania 50–50). */
  pick: { min: number; max: number };
  /** Tamanho do sorteio (ex.: Mega 6; Lotomania 20). */
  drawSize: number;
  /** Extra fixo da aposta: Time do Coração, Mês da Sorte ou trevos. */
  extra?: {
    kind: 'team' | 'month' | 'trevos';
    min: number;
    max: number;
    universe: { min: number; max: number };
  };
  /** Faixas premiadas (docs/12 §1: união hits/extra, com label). */
  prizeTiers: TierRule[];
  /** Preço por jogo simples, com validade e fonte (preços mudam; D20). */
  price: { value: number; validFrom: string; sourceUrl: string };
  /**
   * +Milionária: pares (dezenas, trevos) permitidos (P17).
   * Ausente = todas as combinações são permitidas.
   */
  allowedCombos?: readonly { numbers: number; trevos: number }[];
  /** Valida a aposta: quantidade, duplicatas, faixa do universo e extra. */
  validate(bet: Bet): { valid: true } | { valid: false; errors: ValidationError[] };
  /**
   * Confere a aposta contra o concurso. Analítica (D14): sem expandir jogos.
   * Aposta múltipla de `n` dezenas com `k` acertos rende, para a faixa de
   * `h` acertos, `C(k,h) × C(n−k, g−h)` prêmios, onde `g` = tamanho do jogo
   * simples (`pick.min`) — NÃO o tamanho do sorteio. Para Lotomania
   * (jogo 50, sorteio 20) e Timemania (jogo 10, sorteio 7) a diferença é
   * essencial: a aposta simples de 50/10 dezenas é inteira e rende exatamente
   * a faixa igual a `k` (count(h>0)=0 para h≠k quando n=gameSize).
   */
  check(bet: Bet, draw: DrawResult): CheckOutcome;
}

/** Módulo de uma modalidade (docs/00 P4/§4): registrar e a modalidade está no ar. */
export interface LotteryTheme {
  /** Token de cor do tema claro/escuro (src/styles/tokens.css; docs/02 §4.2). */
  token: string;
}

/**
 * Módulo de uma modalidade = metadados de rota/tema (C0) + contrato completo
 * de regras e dados (C1/Fase 02; docs/12 §3, D32). Um único tipo:
 *
 * - C0: APENAS metadados de rota/tema (`id`, `slug`, `name`, `enabled`,
 *   `theme`) e `seo`. Nenhuma regra de aposta e nenhum dado de concurso.
 * - R4 / docs/12 §3 (R4 estendido): para módulos `enabled`, `rules`,
 *   `schema`, `adapt`, `adaptCommunity`, `drawSchema`, `snapshotSchema` e
 *   `assertConsistency` são OBRIGATÓRIOS, com `rules.id === id` e
 *   `DrawSchema.lottery === id`, verificado por teste do registry.
 */
export interface LotteryModule {
  /** Id canônico da modalidade (= slugs da API da CAIXA; igual a `rules.id`). */
  id: LotteryId;
  /** Slug de URL (docs/00 §4): 'mega-sena', 'lotofacil', 'dupla-sena'... */
  slug: LotterySlug;
  /** Nome de exibição. */
  name: string;
  /** Modalidade habilitada para navegação/rotas (listEnabled; D34). */
  enabled: boolean;
  /** Metadados visuais (docs/00 D6). */
  theme: LotteryTheme;
  /** Metadados de SEO (título/descrição usados por `generateMetadata`). */
  seo: { title: string; description: string };
  /** Regras de aposta/conferência — opcional ATÉ o C1 (docs/12 §2). */
  rules?: LotteryRules;
  /** Validação do payload oficial antes do adapter (docs/00 §5). */
  schema?: PayloadSchema;
  /** Payload bruto da CAIXA → DrawResult normalizado (D13: ints; D27: datas YYYY-MM-DD, centavos). */
  adapt?(raw: unknown, source: DrawResult['source'], opts?: { nowIso?: string }): DrawResult;
  /** Fallback loteriascaixa-api (formato próprio; docs/12 §3, D32). */
  adaptCommunity?(
    raw: unknown,
    source: DrawResult['source'],
    opts?: { nowIso?: string },
  ): DrawResult;
  /** Snapshot: validação do `Draw` na leitura (D23; docs/12 §3). */
  drawSchema?: PayloadSchema;
  /** Snapshot: validação do `draws.json` completo (docs/12 §3). */
  snapshotSchema?: PayloadSchema;
  /** Consistência do `Draw` isolado (docs/12 §4; regras por modalidade). */
  assertConsistency?(draw: DrawResult, nowIso: string): void;
}
