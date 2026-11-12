import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FallbackWarning, type FallbackSource } from '../FallbackWarning';

/**
 * FIXTURE DE COMPONENTE (Fase A): metadados de procedência sintéticos
 * (timestamp/URL/SHA-256 inventados). NÃO representam coleta real.
 */
const FIXTURE_FONTE_COMUNITARIA: FallbackSource = {
  kind: 'fallback-comunitario',
  url: 'https://exemplo.teste/espelho/3084.json',
  fetchedAt: '2025-09-13',
  verifiedOfficial: false,
  sha256: 'abc123def4567890abc123def4567890abc123def4567890abc123def4567890',
};

const FIXTURE_FONTE_OFICIAL: FallbackSource = {
  ...FIXTURE_FONTE_COMUNITARIA,
  kind: 'caixa-oficial',
  verifiedOfficial: true,
};

function markup(source: FallbackSource) {
  return renderToStaticMarkup(<FallbackWarning source={source} />);
}

describe('FallbackWarning (componente atômico puro, D11)', () => {
  it('exibe banner de alerta quando verifiedOfficial === false', () => {
    const html = markup(FIXTURE_FONTE_COMUNITARIA);
    expect(html).toContain('Espelho comunitário');
    expect(html).toContain('confirmação oficial pendente pela CAIXA');
    expect(html).toContain('border-warning');
    expect(html).toContain('bg-warning/10');
  });

  it('mostra a data de coleta formatada em pt-BR sem Date (P7)', () => {
    const html = markup(FIXTURE_FONTE_COMUNITARIA);
    expect(html).toContain('13/09/2025');
  });

  it('expõe a origem do dado como link (rastreabilidade)', () => {
    const html = markup(FIXTURE_FONTE_COMUNITARIA);
    expect(html).toContain(`href="${FIXTURE_FONTE_COMUNITARIA.url}"`);
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('exibe o checksum SHA-256 quando presente', () => {
    const html = markup(FIXTURE_FONTE_COMUNITARIA);
    expect(html).toContain('SHA-256: abc123def4567890');
  });

  it('fonte oficial (verifiedOfficial === true) NÃO renderiza nada', () => {
    const html = markup(FIXTURE_FONTE_OFICIAL);
    expect(html).toBe('');
  });

  it('anuncia o banner em região status (aria)', () => {
    const html = markup(FIXTURE_FONTE_COMUNITARIA);
    expect(html).toContain('role="status"');
  });
});
