import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { StaleBanner } from '../StaleBanner';

/**
 * UX-8(c) / MV2-11 (docs/19 §1.2 item 8 + §1.3): unidade do StaleBanner nos
 * dois modos da matriz UpdateStatus × StaleBanner — o modo `completo` para
 * quando o selo diz "Aguardando o resultado do concurso N", o `contexto`
 * para quando o selo já anuncia "Fonte indisponível" (sem duplicar frase e
 * SEM parêntese órfão quando `ultimoContest === null`).
 */

function markup(props: Parameters<typeof StaleBanner>[0]) {
  return renderToStaticMarkup(<StaleBanner {...props} />).replace(/<!--[\s\S]*?-->/g, '');
}

const BASE = {
  reason: 'ingest-overdue' as const,
  drawDate: '2026-11-10',
  expectedContest: 3085,
};

describe('StaleBanner — matriz UpdateStatus × StaleBanner (UX-8c, docs/19 §1.3)', () => {
  it('modo completo (padrão): aviso datado + motivo em linguagem de leigo', () => {
    const html = markup({ ...BASE });
    expect(html).toContain('role="status"');
    expect(html).toContain('Atualização pendente — último resultado de 10/11/2026.');
    // MV2-11: nada de jargão ("ingestão oficial" saiu).
    expect(html).toContain('A atualização aguarda o resultado oficial da CAIXA.');
    expect(html).toContain('Concurso esperado: 3085.');
    expect(html).not.toContain('ingestão');
    expect(html).not.toContain('snapshot');
  });

  it('modo completo integrity-last-good: motivo da falha de verificação, leigo', () => {
    const html = markup({ ...BASE, reason: 'integrity-last-good' });
    expect(html).toContain(
      'Falha temporária na verificação com a fonte — exibindo o último resultado confirmado.',
    );
    expect(html).not.toContain('snapshot íntegro');
  });

  it('modo contexto: SÓ o contexto complementar, sem repetir a frase do selo', () => {
    const html = markup({ ...BASE, modo: 'contexto', ultimoContest: 3084 });
    expect(html).toContain('Último concurso salvo: 3084 (10/11/2026).');
    expect(html).toContain('Confirme sempre no canal oficial da CAIXA');
    // NÃO duplica o que o selo do UpdateStatus já anuncia (matriz, linha 3).
    expect(html).not.toContain('Atualização pendente');
    expect(html).not.toContain('Fonte indisponível');
    expect(html).not.toContain('ingestão');
  });

  it('modo contexto SEM ultimoContest: "Último resultado de DD/MM" — sem parêntese órfão', () => {
    const html = markup({ ...BASE, modo: 'contexto', ultimoContest: null });
    expect(html).toContain('Último resultado de 10/11/2026.');
    expect(html).not.toContain('(10/11/2026)');
    expect(html).not.toContain('()');
  });

  it('modo contexto com expectedContest: o concurso esperado NÃO aparece (só o salvo)', () => {
    const html = markup({ ...BASE, modo: 'contexto', ultimoContest: null });
    expect(html).not.toContain('Concurso esperado');
  });
});
