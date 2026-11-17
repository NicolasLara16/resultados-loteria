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
      {/* MV2-06 (docs/19 §6.4): <table> SEMÂNTICA em ambos os tamanhos — em
          < 640px cada faixa vira um bloco empilhado (faixa à esquerda,
          ganhadores/prêmio em linha própria, com os rótulos das colunas em
          sr-only inline), eliminando as quebras de 3-4 linhas do rateio da
          Lotomania a 360px; >= 640px mantém a tabela de 3 colunas. */}
      <table className="block w-full text-left text-sm sm:table">
        <caption className="sr-only">
          Faixas de premiação oficial com quantidade de ganhadores e prêmio unitário
        </caption>
        <thead className="hidden sm:table-header-group">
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
        <tbody className="block sm:table-row-group">
          {prizes.map((prize) => {
            const semRateio = prize.winners === 0;
            return (
              <tr
                key={prize.tier}
                className="block border-b border-border/60 py-2 sm:table-row sm:py-0"
              >
                <th scope="row" className="block py-1 pr-2 font-medium sm:table-cell sm:py-2">
                  {prize.description}
                  {accumulated && prize.tier === 1 && (
                    <span className="ml-2 inline-block align-middle">
                      <Badge tone="accent" themeToken={themeToken}>
                        ACUMULOU
                      </Badge>
                    </span>
                  )}
                </th>
                <td className="block py-0.5 pr-2 tabular-nums sm:table-cell sm:py-2">
                  <span className="sr-only sm:hidden">Ganhadores: </span>
                  {formatInt(prize.winners)}
                </td>
                <td className="block py-0.5 tabular-nums sm:table-cell sm:py-2">
                  <span className="sr-only sm:hidden">Prêmio por ganhador: </span>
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
