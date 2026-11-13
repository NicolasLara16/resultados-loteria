/**
 * Configuração ESTRUTURAL do volante por modalidade (docs/11 §3.1/§4.1 +
 * docs/12 §2.2). Dados de APRESENTAÇÃO e PRECIFICAÇÃO ONLY: nenhuma regra de
 * conferência vive aqui — quando o N2 (op-logica) entregar os `rules` de cada
 * modalidade, este mapa passa a alimentar-se de `LotteryModule` e os campos
 * duplicados (universe/pick/price) são removidos (single source of truth).
 *
 * PLANO DA TROCA D42 (docs/14 §4.1 etapa 3.1-4 e §7; F6 do docs/14):
 * cada PR de habilitação (D34, ordem 3.1-5: Quina → Lotofácil → Lotomania)
 * remove a duplicata da SUA modalidade, e o volante passa a ler `rules`
 * (via getLottery(slug).rules no servidor / getRulesForClient no cliente):
 * 1. `universe`  ← rules.universe (Lotomania 0–99: "00" no fim do bilhete,
 *    apresentação — dezenasDoVolante mantém o shift do 0);
 * 2. `pick`      ← rules.pick (min/max); `gameSize` ← rules.pick.min (D14:
 *    g = tamanho do jogo simples);
 * 3. `price`     ← rules.price (value = centavos D27, validFrom, sourceUrl —
 *    a tabela versionada passa a viver SÓ no rules.ts, B2/D20);
 * 4. `resumo`    ← derivável de rules ("min a max dezenas de X a Y") ou
 *    permanece como texto de apresentação;
 * 5. RESTAM neste arquivo só dados de APRESENTAÇÃO: id/slug/name,
 *    `grid` (geometria do docs/15 §6.1: Quina 8×10, Lotofácil 5×5,
 *    Lotomania 10×10 — presentación, não regra), `theme.token` e `blocked`.
 * Até o rules.ts da modalidade chegar (3.1-A do op-logica), a config segue
 * como está — NADA aqui é habilitado: registry `enabled: false` (D34).
 *
 * Preços: SEMPRE da tabela versionada (centavos D27, validFrom + sourceUrl da
 * verificação de 12/11/2026), com o aviso "a CAIXA prevalece" na exibição.
 * NUNCA os preços do protótipo por conta própria.
 *
 * Timemania: BLOQUEADA — a lista oficial dos 80 times (F7/P15) não existe no
 * repositório e não pode ser inventada; o seletor de time fica fora do
 * componente até `teams.ts` chegar.
 */

export interface VolanteExtraConfig {
  kind: 'trevos' | 'mes' | 'time';
  min: number;
  max: number;
  /** Universo do extra (trevos 1–6; mês 1–12; time 1–80 sem lista ainda). */
  universe: { min: number; max: number };
  /** Rótulo do grupo (usado no aria-label e no cabeçalho do seletor). */
  label: string;
}

export interface VolantePriceConfig {
  /** Preço do jogo simples/base em CENTAVOS (D27). */
  baseCents: number;
  /** Início da validade do preço verificado (`YYYY-MM-DD`). */
  validFrom: string;
  /** URL da fonte oficial da verificação do preço. */
  sourceUrl: string;
}

export interface VolanteModalityConfig {
  id: string;
  slug: string;
  name: string;
  /** Resumo curto da regra oficial (ex.: "6 a 20 de 01 a 60"). */
  resumo: string;
  universe: { min: number; max: number };
  /** Geometria do volante físico (docs/11 §3.1). */
  grid: { rows: number; cols: number };
  pick: { min: number; max: number };
  /** Tamanho do jogo simples para C(n, g) (Lotomania 50; Timemania 10). */
  gameSize: number;
  extra: VolanteExtraConfig | null;
  price: VolantePriceConfig;
  /** B4: identidade cromática em tokens.css (--color-lottery-<token>), com
   * contraste provado por teste unitário — NUNCA hex aqui (paleta própria do
   * portal, sem marca da CAIXA, docs/11 §2.2 + parecer B3/B4). */
  theme: { token: string };
  blocked?: { reason: string };
}

const PRECO_FONTE_LANDING = (id: string) =>
  `https://loterias.caixa.gov.br/wps/portal/loterias/landing/${id}`;
const PRECO_VALIDADE = '2026-11-12';

function preco(baseCents: number, id: string): VolantePriceConfig {
  return { baseCents, validFrom: PRECO_VALIDADE, sourceUrl: PRECO_FONTE_LANDING(id) };
}

/** As 8 modalidades do docs/11 §3.1, na ordem de exibição do seletor. */
export const VOLANTE_MODALIDADES: readonly VolanteModalityConfig[] = Object.freeze([
  {
    id: 'megasena',
    slug: 'mega-sena',
    name: 'Mega-Sena',
    resumo: '6 a 20 dezenas de 01 a 60',
    universe: { min: 1, max: 60 },
    grid: { rows: 6, cols: 10 },
    pick: { min: 6, max: 20 },
    gameSize: 6,
    extra: null,
    price: preco(600, 'megasena'),
    theme: { token: 'mega-sena' },
  },
  {
    id: 'lotofacil',
    slug: 'lotofacil',
    name: 'Lotofácil',
    resumo: '15 a 20 dezenas de 01 a 25',
    universe: { min: 1, max: 25 },
    grid: { rows: 5, cols: 5 },
    pick: { min: 15, max: 20 },
    gameSize: 15,
    extra: null,
    price: preco(350, 'lotofacil'),
    theme: { token: 'lotofacil' },
  },
  {
    id: 'quina',
    slug: 'quina',
    name: 'Quina',
    resumo: '5 a 15 dezenas de 01 a 80',
    universe: { min: 1, max: 80 },
    grid: { rows: 8, cols: 10 },
    pick: { min: 5, max: 15 },
    gameSize: 5,
    extra: null,
    price: preco(300, 'quina'),
    theme: { token: 'quina' },
  },
  {
    id: 'lotomania',
    slug: 'lotomania',
    name: 'Lotomania',
    resumo: '50 dezenas fixas de 00 a 99',
    universe: { min: 0, max: 99 },
    grid: { rows: 10, cols: 10 },
    pick: { min: 50, max: 50 },
    gameSize: 50,
    extra: null,
    price: preco(300, 'lotomania'),
    theme: { token: 'lotomania' },
  },
  {
    id: 'duplasena',
    slug: 'dupla-sena',
    name: 'Dupla Sena',
    resumo: '6 a 15 dezenas de 01 a 50 (2 sorteios)',
    universe: { min: 1, max: 50 },
    grid: { rows: 5, cols: 10 },
    pick: { min: 6, max: 15 },
    gameSize: 6,
    extra: null,
    price: preco(300, 'duplasena'),
    theme: { token: 'dupla-sena' },
  },
  {
    id: 'timemania',
    slug: 'timemania',
    name: 'Timemania',
    resumo: '10 dezenas fixas de 01 a 80 + 1 Time do Coração',
    universe: { min: 1, max: 80 },
    grid: { rows: 8, cols: 10 },
    pick: { min: 10, max: 10 },
    gameSize: 10,
    extra: {
      kind: 'time',
      min: 1,
      max: 1,
      universe: { min: 1, max: 80 },
      label: 'Time do Coração',
    },
    price: preco(350, 'timemania'),
    theme: { token: 'timemania' },
    // F7/P15: sem a lista oficial dos 80 times a Timemania não habilita.
    blocked: { reason: 'Aguardando a lista oficial dos 80 times do Time do Coração.' },
  },
  {
    id: 'diadesorte',
    slug: 'dia-de-sorte',
    name: 'Dia de Sorte',
    resumo: '7 a 15 dezenas de 01 a 31 + 1 Mês de Sorte',
    universe: { min: 1, max: 31 },
    grid: { rows: 5, cols: 7 },
    pick: { min: 7, max: 15 },
    gameSize: 7,
    extra: { kind: 'mes', min: 1, max: 1, universe: { min: 1, max: 12 }, label: 'Mês de Sorte' },
    price: preco(250, 'diadesorte'),
    theme: { token: 'dia-de-sorte' },
  },
  {
    id: 'maismilionaria',
    slug: 'mais-milionaria',
    name: '+Milionária',
    resumo: '6 a 12 dezenas de 01 a 50 + 2 a 6 Trevos',
    universe: { min: 1, max: 50 },
    grid: { rows: 5, cols: 10 },
    pick: { min: 6, max: 12 },
    gameSize: 6,
    extra: {
      kind: 'trevos',
      min: 2,
      max: 6,
      universe: { min: 1, max: 6 },
      label: 'Trevos da Sorte',
    },
    price: preco(600, 'maismilionaria'),
    theme: { token: 'mais-milionaria' },
  },
]);

/** Dezenas do volante na ordem visual: 1..max, e a Lotomania fecha com o 00. */
export function dezenasDoVolante(cfg: VolanteModalityConfig): number[] {
  const dezenas: number[] = [];
  for (let n = cfg.universe.min; n <= cfg.universe.max; n++) dezenas.push(n);
  // docs/11 §3.1/§7: a Lotomania inicia em 01 e põe o 00 no fim do bilhete.
  if (cfg.universe.min === 0) {
    const zero = dezenas.shift();
    if (zero !== undefined) dezenas.push(zero);
  }
  return dezenas;
}
