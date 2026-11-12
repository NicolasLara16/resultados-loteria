/**
 * Registry das modalidades (docs/00 D6/§4, docs/06 §1): domínio puro, sem
 * Next/React. Fusão C0 (acordo com adm-eng): o `LotteryModule` único é o
 * contrato do docs/00 §4 em `types.ts`, com os metadados de rota/tema
 * obrigatórios e `rules`/`schema`/`adapt` opcionais até o C1.
 *
 * NESTE CICLO (C0): APENAS metadados de rota e tema. Nenhuma regra de aposta
 * e nenhum dado de concurso (nada chega aqui antes do C1, docs/05).
 * Adicionar uma modalidade = criar `src/lotteries/<id>/`, completar o módulo
 * com `rules`/`schema`/`adapt` e registrá-lo na tabela abaixo.
 *
 * R2 (SEO): `getLottery` casa SOMENTE pelo slug de URL EXATO — sem trim e sem
 * case-insensitive — para que `/MEGA-SENA` e `/mega-sena ` nunca respondam
 * 200 (URLs duplicadas indexáveis). O id canônico tem busca separada em
 * `getById`, apenas para uso interno (rotas usam só `getLottery`).
 */

import type { LotteryModule } from './types';

export type { LotteryModule, LotteryTheme } from './types';

/** Metadados de rota/tema por modalidade (nenhuma com `rules` no C0). */
const MODULES: readonly LotteryModule[] = Object.freeze([
  Object.freeze({
    id: 'megasena',
    slug: 'mega-sena',
    name: 'Mega-Sena',
    enabled: true, // única habilitada no C0: necessária ao E2E de /mega-sena/conferir
    theme: { token: 'lottery-mega-sena' },
    seo: {
      title: 'Mega-Sena',
      description: 'Resultados e conferência de apostas da Mega-Sena, direto no navegador.',
    },
  }),
]);

/** Modalidades habilitadas (cópia; usada por navegação/sitemap). */
export function listEnabled(): LotteryModule[] {
  return MODULES.filter((module) => module.enabled);
}

/**
 * Todas as modalidades registradas, habilitadas ou não (uso interno/admin).
 * Devolve uma CÓPIA readonly: mutações externas nunca afetam o registro.
 */
export function listAll(): readonly LotteryModule[] {
  return MODULES.slice();
}

/**
 * Busca por **slug de URL EXATO** (`mega-sena`). Sem trim e sem
 * case-insensitive (R2): qualquer variação de caixa, espaços ou prefixo
 * (`/mega-sena`) devolve `undefined`, e a rota responde 404 (sem canonical
 * duplicado). As rotas usam apenas esta função.
 */
export function getLottery(slug: string): LotteryModule | undefined {
  return MODULES.find((module) => module.enabled && module.slug === slug);
}

/**
 * Busca por **id canônico exato** (`megasena`) — USO INTERNO apenas
 * (ingestão, administração); rotas públicas usam só `getLottery`.
 * Devolve módulos habilitados ou não.
 */
export function getById(id: string): LotteryModule | undefined {
  return MODULES.find((module) => module.id === id);
}
