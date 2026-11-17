/**
 * Registry das modalidades (docs/00 D6/§4, docs/06 §1): domínio puro, sem
 * Next/React. Fusão C0 (acordo com adm-eng): o `LotteryModule` único é o
 * contrato do docs/00 §4 em `types.ts`, com os metadados de rota/tema
 * obrigatórios e `rules`/`schema`/`adapt` opcionais até o C1.
 *
 * NESTE CICLO (3.2): as 7 modalidades registradas têm o bloco de dados
 * completo (D32); Mega-Sena, Quina, Lotofácil e Lotomania habilitadas (D34);
 * Dupla Sena, Timemania e Dia de Sorte com `enabled: false` até o PR de
 * habilitação (3.2-5). Adicionar uma modalidade
 * = criar `src/lotteries/<id>/`, completar o módulo com `rules`/`schema`/
 * `adapt` e registrá-lo na tabela abaixo.
 *
 * R2 (SEO): `getLottery` casa SOMENTE pelo slug de URL EXATO — sem trim e sem
 * case-insensitive — para que `/MEGA-SENA` e `/mega-sena ` nunca respondam
 * 200 (URLs duplicadas indexáveis). O id canônico tem busca separada em
 * `getById`, apenas para uso interno (rotas usam só `getLottery`).
 */

import type { LotteryModule } from './types';
import { megaSenaModule } from '../megasena';
import { lotofacilModule } from '../lotofacil';
import { quinaModule } from '../quina';
import { lotomaniaModule } from '../lotomania';
import { duplaSenaModule } from '../duplasena';
import { timemaniaModule } from '../timemania';
import { diaDeSorteModule } from '../diadesorte';

export type { LotteryModule, LotteryTheme } from './types';

/**
 * Módulos registrados (docs/06 §1: uma modalidade = uma pasta + registro).
 * Ciclo 3.1-B: Lotofácil, Quina e Lotomania entraram com `rules` e o bloco de
 * dados completo (`schema`/`adapt`/…, D32), com `enabled: false` (D34 —
 * habilitação só no PR completo, 3.1-5). R4 vale para módulos ENABLED e segue
 * fechado pela Mega, pela Quina e pela Lotofácil.
 */
const MODULES: readonly LotteryModule[] = Object.freeze([
  Object.freeze(megaSenaModule),
  Object.freeze(lotofacilModule),
  Object.freeze(quinaModule),
  Object.freeze(lotomaniaModule),
  // Ciclo 3.2 (docs/14 §4.2): Dupla Sena, Timemania e Dia de Sorte entraram
  // com `rules` (3.2-1) e o bloco de dados (3.2-3), ainda `enabled: false`
  // (D34; R4 não se aplica a módulos desabilitados).
  Object.freeze(duplaSenaModule),
  Object.freeze(timemaniaModule),
  Object.freeze(diaDeSorteModule),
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

/** Verifica se o módulo tem o bloco de dados completo (D32 / R4). */
export function hasDataBlock(module: LotteryModule): boolean {
  return Boolean(
    module.rules &&
    module.schema &&
    module.adapt &&
    module.adaptCommunity &&
    module.drawSchema &&
    module.snapshotSchema &&
    module.assertConsistency,
  );
}

/** Modalidades registradas com bloco de dados completo (usado pela CLI/ingestão). */
export function listWithData(): LotteryModule[] {
  return MODULES.filter(hasDataBlock);
}
