/**
 * Testes da guarda do M-1 (docs/13 "M auditoria final"): o
 * `debugLayoutPreview` NUNCA liga em produção real. Com só
 * `ADS_DEBUG_LAYOUT=1` (a env que o achado mostrou vazar) NÃO há preview;
 * exige TAMBÉM `ADS_DEBUG_E2E_BUILD=1`, que só a infraestrutura de E2E
 * define (o build do momento B roda `NODE_ENV=production` com as duas).
 */

import { afterEach, describe, expect, it } from 'vitest';

import { debugLayoutPreviewEnabled } from '../debug-preview';

describe('debugLayoutPreviewEnabled (M-1): duas envs, nunca produção real', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env.ADS_DEBUG_LAYOUT = original.ADS_DEBUG_LAYOUT;
    process.env.ADS_DEBUG_E2E_BUILD = original.ADS_DEBUG_E2E_BUILD;
    delete process.env.ADS_DEBUG_LAYOUT;
    delete process.env.ADS_DEBUG_E2E_BUILD;
  });

  it('ADS_DEBUG_LAYOUT=1 SOZINHO → false (o vazamento do achado M-1 não abre preview)', () => {
    process.env.ADS_DEBUG_LAYOUT = '1';
    delete process.env.ADS_DEBUG_E2E_BUILD;
    expect(debugLayoutPreviewEnabled({ ADS_DEBUG_LAYOUT: '1' })).toBe(false);
    expect(debugLayoutPreviewEnabled()).toBe(false); // lendo o process.env sujo
  });

  it('as duas envs → true, inclusive com NODE_ENV=production (build E2E do momento B)', () => {
    expect(
      debugLayoutPreviewEnabled({
        ADS_DEBUG_LAYOUT: '1',
        ADS_DEBUG_E2E_BUILD: '1',
        NODE_ENV: 'production',
      }),
    ).toBe(true);
  });

  it('NODE_ENV=production com só ADS_DEBUG_LAYOUT → false (deploy real seguro)', () => {
    expect(debugLayoutPreviewEnabled({ ADS_DEBUG_LAYOUT: '1', NODE_ENV: 'production' })).toBe(
      false,
    );
  });

  it('nenhuma env / só a segunda → false', () => {
    expect(debugLayoutPreviewEnabled({})).toBe(false);
    expect(debugLayoutPreviewEnabled({ ADS_DEBUG_E2E_BUILD: '1' })).toBe(false);
    expect(debugLayoutPreviewEnabled({ ADS_DEBUG_LAYOUT: '0', ADS_DEBUG_E2E_BUILD: '1' })).toBe(
      false,
    );
  });
});
