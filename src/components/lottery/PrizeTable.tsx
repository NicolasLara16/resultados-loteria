import { Badge } from '@/components/ui/Badge';
import { formatBRLFromCents, formatInt } from './format';

/** Faixa do rateio — o tipo canônico é o do domínio (docs/09 D27). */
export type PrizeTier = import('@/lotteries/core/types').PrizeTier;

export interface PrizeTableProps {
  prizes: PrizeTier[];
  accumulated: boolean;
  status: 'parcial' | 'completo';
  /** Sufixo do token de cor da modalidade (docs/15 §8.4 item 2). */
  themeToken?: string;
}

/**
 * Tabela oficial de premiação (docs/10 §3.4). Server-safe, puro.
 * - `parcial`: badge "Rateio em apuração pela CAIXA" e valores OMITIDOS.
 * - Faixa com winners === 0: "Acumulou: sem rateio nesta faixa" — nunca
 *   estimativa percentual inventada (D20).
 * - `accumulated`: badge "ACUMULOU" na faixa principal (Sena).
 */
export function PrizeTable({
  prizes,
  accumulated,
  status,
  themeToken = 'mega-sena',
}: PrizeTableProps) {
  const parcial = status === 'parcial';

  return (
    <section aria-label="Premiação oficial">
      {parcial && (
        <p role="status" className="mb-2">
          <Badge tone="neutral">Rateio em apuração pela CAIXA</Badge>
        </p>
      )}
      <table className="w-full text-left text-sm">
        <caption className="sr-only">
          Faixas de premiação oficial com quantidade de ganhadores e prêmio unitário
        </caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-2 font-semibold">
              Faixa
            </th>
            <th scope="col" className="py-2 pr-2 font-semibold">
              Ganhadores
            </th>
            <th scope="col" className="py-2 font-semibold">
              Prêmio por ganhador
            </th>
          </tr>
        </thead>
        <tbody>
          {prizes.map((prize) => {
            const semRateio = prize.winners === 0;
            return (
              <tr key={prize.tier} className="border-b border-border/60">
                <th scope="row" className="py-2 pr-2 font-medium">
                  {prize.description}
                  {accumulated && prize.tier === 1 && (
                    <span className="ml-2 inline-block align-middle">
                      <Badge tone="accent" themeToken={themeToken}>
                        ACUMULOU
                      </Badge>
                    </span>
                  )}
                </th>
                <td className="py-2 pr-2 tabular-nums">{formatInt(prize.winners)}</td>
                <td className="py-2 tabular-nums">
                  {parcial
                    ? '—'
                    : semRateio
                      ? 'Acumulou: sem rateio nesta faixa'
                      : formatBRLFromCents(prize.prizeCents)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
