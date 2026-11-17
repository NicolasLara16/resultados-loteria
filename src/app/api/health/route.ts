/**
 * `GET /api/health` (docs/00 §7; docs/17 §2.4, D55; etapa A4) — resumo do
 * estado dos dados por modalidade, SEM segredos e SEM detalhes internos:
 * nenhum host, caminho, URL, erro cru ou dado de aposta aparece aqui.
 *
 * Por modalidade (`listWithData()`, D44): `ok` | `stale` | `failing` |
 * `unknown` (docs/17 §2.4):
 * - `failing`/`blocked` no status da ingestão → `failing` (fonte com
 *   problema; o site continua com o último válido, D10);
 * - senão, o estado do snapshot: `ok`/`stale` do `DrawService`;
 * - sem snapshot (`unavailable`) → `unknown` (nunca dado fictício).
 *
 * O healthcheck do container NUNCA é derrubado por falha da fonte (docs/17
 * §2.4): a resposta é sempre 200; `status: 'degraded'` apenas sinaliza
 * (`stale` = ingestão atrasada além do esperado, docs/00 §7). Cabeçalhos
 * sem cache (`no-store`).
 */

import { getDrawService } from '@/data/service';
import { listWithData } from '@/lotteries/core/registry';

export const dynamic = 'force-dynamic';

export type HealthPerLottery = 'ok' | 'stale' | 'failing' | 'unknown';

export async function GET() {
  const service = getDrawService();
  const data: Record<string, HealthPerLottery> = {};
  let degraded = false;
  for (const mod of listWithData()) {
    const status = await service.getStatus(mod.id);
    if (status !== undefined && (status.health === 'failing' || status.health === 'blocked')) {
      data[mod.id] = 'failing';
      degraded = true;
      continue;
    }
    const latest = await service.getLatest(mod.id);
    if (latest.state === 'ok') {
      data[mod.id] = 'ok';
    } else if (latest.state === 'stale') {
      data[mod.id] = 'stale'; // ingestão atrasada além do esperado (docs/00 §7)
      degraded = true;
    } else {
      data[mod.id] = 'unknown'; // sem snapshot válido; nunca dado fictício
    }
  }
  return Response.json(
    { status: degraded ? 'degraded' : 'ok', data, time: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
