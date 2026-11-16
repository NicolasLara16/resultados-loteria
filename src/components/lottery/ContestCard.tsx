import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import type { DrawSummary } from '@/data/types';

import { formatDateBR, padDezena } from './format';

export interface ContestCardProps {
  lotterySlug: string;
  lotteryName: string;
  summary: DrawSummary;
  /** Sufixo do token de cor da modalidade (docs/15 §8.4 item 2). */
  themeToken?: string;
}

/**
 * Card compacto de um concurso para o histórico (docs/09 §9). Server-safe.
 * Link interno do informativo: next/link permitido (D21 só restringe /conferir).
 */
export function ContestCard({
  lotterySlug,
  lotteryName,
  summary,
  themeToken = 'mega-sena',
}: ContestCardProps) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          <Link
            href={`/${lotterySlug}/concurso/${summary.contest}`}
            className="underline-offset-2 hover:underline"
          >
            {lotteryName} · concurso {summary.contest}
          </Link>
        </h2>
        <span className="text-sm text-text-muted">{formatDateBR(summary.drawDate)}</span>
      </div>
      <ul
        className={`volante-theme theme-${themeToken} mt-3 flex flex-wrap items-center gap-2`}
        aria-label={`Dezenas do concurso ${summary.contest}`}
      >
        {summary.numbers.map((n) => (
          <li
            key={n}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-bold tabular-nums text-accent-ink"
          >
            {padDezena(n)}
          </li>
        ))}
      </ul>
      <div className={`volante-theme theme-${themeToken} mt-3 flex flex-wrap items-center gap-2`}>
        {summary.status === 'parcial' && <Badge tone="neutral">Rateio em apuração</Badge>}
        {summary.accumulated && <Badge tone="accent">Acumulou</Badge>}
        {!summary.verifiedOfficial && <Badge tone="neutral">Confirmação oficial pendente</Badge>}
      </div>
    </Card>
  );
}
