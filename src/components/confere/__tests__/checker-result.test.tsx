import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { CheckerResult } from '../CheckerResult';
import type { CheckOutcome, DrawResult } from '@/lotteries/core/types';

/**
 * FIXTURES DE COMPONENTE (Fase C): CheckOutcome sintético, no FORMATO do
 * docs/09 §5.2. NÃO é resultado de conferência real — as conferências reais
 * vêm de `megaSenaRules.check` no cliente.
 */
const FIXTURE_DRAW: DrawResult = {
  lottery: 'megasena',
  contest: 3000,
  drawDate: '2025-09-10',
  special: false,
  numbers: [3, 17, 28, 41, 52, 59],
  extra: null,
  prizes: [],
  accumulated: false,
  status: 'completo',
  source: {
    kind: 'caixa-oficial',
    url: 'https://fixture.teste/caixa',
    fetchedAt: '2025-09-10T22:00:00-03:00',
    verifiedOfficial: true,
  },
};

function fixtureOutcome(over: Partial<CheckOutcome>): CheckOutcome {
  return {
    games: 1,
    hits: 0,
    matchedNumbers: [],
    wins: [
      { tier: 1, kind: 'hits', hits: 6, label: 'Sena', count: 0, unitPrizeCents: null },
      { tier: 2, kind: 'hits', hits: 5, label: 'Quina', count: 0, unitPrizeCents: null },
      { tier: 3, kind: 'hits', hits: 4, label: 'Quadra', count: 0, unitPrizeCents: null },
    ],
    prizeStatus: 'oficial',
    estimatedTotalCents: null,
    ...over,
  };
}

function markup(outcome: CheckOutcome, draw = FIXTURE_DRAW) {
  return renderToStaticMarkup(<CheckerResult outcome={outcome} draw={draw} />).replace(
    /<!--[\s\S]*?-->/g,
    '',
  );
}

describe('CheckerResult (docs/10 §3.6, D9/D14/D20)', () => {
  it('não premiado: mensagem amigável com o nº de acertos', () => {
    const html = markup(fixtureOutcome({ hits: 2 }));
    expect(html).toContain('Não foi premiado neste concurso. Você acertou 2 dezenas.');
  });

  it('singulariza "1 dezena" no não premiado', () => {
    expect(markup(fixtureOutcome({ hits: 1 }))).toContain('Você acertou 1 dezena.');
  });

  it('premiado: faixas com cotas (D14) e valor total da faixa em BRL', () => {
    const html = markup(
      fixtureOutcome({
        hits: 5,
        matchedNumbers: [3, 17, 28, 41, 52],
        wins: [
          { tier: 1, kind: 'hits', hits: 6, label: 'Sena', count: 0, unitPrizeCents: null },
          { tier: 2, kind: 'hits', hits: 5, label: 'Quina', count: 1, unitPrizeCents: 78_726_100 },
          { tier: 3, kind: 'hits', hits: 4, label: 'Quadra', count: 0, unitPrizeCents: null },
        ],
        estimatedTotalCents: 78_726_100,
      }),
    );
    expect(html).toContain('Quina (5 acertos): 1 cota');
    expect(html).toContain('R$\u00A0787.261,00');
    expect(html).toContain('Sena (6 acertos): sem prêmio nesta faixa');
    expect(html).toContain('Estimativa total');
  });

  it('dezenas acertadas em destaque (Ball hit, docs/10 §3.6)', () => {
    const html = markup(
      fixtureOutcome({
        hits: 5,
        matchedNumbers: [3, 17, 28, 41, 52],
        wins: [
          { tier: 1, kind: 'hits', hits: 6, label: 'Sena', count: 0, unitPrizeCents: null },
          { tier: 2, kind: 'hits', hits: 5, label: 'Quina', count: 1, unitPrizeCents: 78_726_100 },
          { tier: 3, kind: 'hits', hits: 4, label: 'Quadra', count: 0, unitPrizeCents: null },
        ],
        estimatedTotalCents: 78_726_100,
      }),
    );
    expect(html).toContain('bg-success');
    expect(html).toContain('aria-label="Dezena 3, acerto da aposta"');
  });

  it('em apuração: badge de rateio pendente e sem valor total (D9)', () => {
    const html = markup(
      fixtureOutcome({
        hits: 5,
        prizeStatus: 'em-apuracao',
        estimatedTotalCents: null,
        wins: [
          { tier: 1, kind: 'hits', hits: 6, label: 'Sena', count: 0, unitPrizeCents: null },
          { tier: 2, kind: 'hits', hits: 5, label: 'Quina', count: 1, unitPrizeCents: null },
          { tier: 3, kind: 'hits', hits: 4, label: 'Quadra', count: 0, unitPrizeCents: null },
        ],
      }),
    );
    expect(html).toContain('Rateio em apuração pela CAIXA');
    expect(html).not.toContain('Estimativa total');
    expect(html).toContain('valor em apuração');
  });

  it('aviso legal do bilhete oficial presente (D9/D20)', () => {
    expect(markup(fixtureOutcome({}))).toContain(
      'O comprovante oficial para resgate é o bilhete impresso da CAIXA.',
    );
  });

  it('região viva polite/atomic anuncia o resultado (docs/10 §5.2)', () => {
    const html = markup(fixtureOutcome({ hits: 5 }));
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-atomic="true"');
  });

  it('mostra jogos simples equivalentes (games)', () => {
    expect(markup(fixtureOutcome({ games: 7 }))).toContain(
      'Aposta de 7 jogo(s) simples equivalente(s)',
    );
  });

  it('faixa cujo label JÁ É a contagem aparece UMA vez (parecer adm-design; Lotofácil/Lotomania)', () => {
    const html = markup(
      fixtureOutcome({
        hits: 15,
        matchedNumbers: [1, 2, 3, 5, 8, 9, 12, 13, 15, 18, 19, 21, 22, 24, 25],
        wins: [
          { tier: 1, kind: 'hits', hits: 15, label: '15 acertos', count: 1, unitPrizeCents: 1000 },
          { tier: 2, kind: 'hits', hits: 14, label: '14 acertos', count: 0, unitPrizeCents: null },
        ],
        estimatedTotalCents: 1000,
      }),
    );
    expect(html).toContain('15 acertos: 1 cota');
    expect(html).not.toContain('15 acertos (15 acertos)');
    expect(html).toContain('14 acertos: sem prêmio nesta faixa');
    expect(html).not.toContain('14 acertos (14 acertos)');
  });

  it('faixa do ZERADO ("0 acertos") também NÃO duplica o rótulo (Lotomania, D46)', () => {
    // Aposta premiada no zerado: hits 0 e a faixa 7 premia 1 cota (o hits do
    // outcome é 0, mas a aposta É premiada — caso único da Lotomania).
    const html = markup(
      fixtureOutcome({
        hits: 0,
        wins: [
          { tier: 1, kind: 'hits', hits: 20, label: '20 acertos', count: 0, unitPrizeCents: null },
          { tier: 7, kind: 'hits', hits: 0, label: '0 acertos', count: 1, unitPrizeCents: 0 },
        ],
        estimatedTotalCents: 0,
      }),
    );
    // Premiada: 1 cota na faixa do zerado — nunca "0 acertos (0 acertos)".
    expect(html).toContain('0 acertos: 1 cota');
    expect(html).not.toContain('0 acertos (0 acertos)');
    expect(html).not.toContain('Não foi premiado neste concurso');
  });

  it('nome e tema vêm da apresentação (docs/15 §8.1 item 4, sem fallback Mega)', () => {
    const html = limpar(
      renderToStaticMarkup(
        <CheckerResult
          outcome={fixtureOutcome({
            hits: 5,
            matchedNumbers: [3, 17, 28, 41, 52],
            wins: [
              {
                tier: 1,
                kind: 'hits',
                hits: 5,
                label: 'Quina',
                count: 1,
                unitPrizeCents: 1_000,
              },
            ],
            estimatedTotalCents: 1_000,
          })}
          draw={{ ...FIXTURE_DRAW, lottery: 'quina' }}
          lotteryName="Quina"
          themeToken="quina"
        />,
      ),
    );
    expect(html).toContain('da Quina.');
    expect(html).toContain('theme-quina');
    expect(html).not.toContain('Mega-Sena');
  });
});

/** React SSR insere <!-- --> entre nós de texto adjacentes. */
function limpar(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '');
}
