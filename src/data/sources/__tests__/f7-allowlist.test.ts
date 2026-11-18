/**
 * Testes da allowlist F7 (lista oficial dos 80 times do coração da
 * Timemania; autorização do usuário em 2026-11-18): host `www.caixa.gov.br`
 * RESTRITO POR CAMINHO — só a página de downloads da Timemania e arquivos
 * sob `/Downloads/loterias-timemania/`; HTTPS/443; nada fora disso.
 * A ingestão da API (ALLOWED_HOSTNAMES) NÃO muda.
 */

import { describe, expect, it } from 'vitest';

import { fetchSourceJson } from '../http';
import { ALLOWED_HOSTNAMES, checkTimemaniaF7Url, TIMEMANIA_F7 } from '../hosts';

describe('allowlist F7 — www.caixa.gov.br restrito por caminho', () => {
  it('ACEITA a página de downloads (exata, sem query/fragmento)', () => {
    const check = checkTimemaniaF7Url(TIMEMANIA_F7.downloadsPage);
    expect(check.ok).toBe(true);
  });

  it('ACEITA arquivos sob o prefixo /Downloads/loterias-timemania/', () => {
    for (const file of [
      'https://www.caixa.gov.br/Downloads/loterias-timemania/times-do-coracao.pdf',
      'https://www.caixa.gov.br/Downloads/loterias-timemania/ListadeTimesdoCoracao_05-2022.pdf',
    ]) {
      expect(checkTimemaniaF7Url(file).ok, file).toBe(true);
    }
  });

  it('RECUSA http (e qualquer porta ≠ 443)', () => {
    expect(checkTimemaniaF7Url('http://www.caixa.gov.br/site/Paginas/downloads.aspx').ok).toBe(
      false,
    );
    expect(
      checkTimemaniaF7Url('https://www.caixa.gov.br:8443/site/Paginas/downloads.aspx').ok,
    ).toBe(false);
  });

  it('RECUSA caminhos fora da allowlist (inclusive outros do mesmo host)', () => {
    for (const url of [
      'https://www.caixa.gov.br/',
      'https://www.caixa.gov.br/site/Paginas/index.aspx',
      'https://www.caixa.gov.br/site/Paginas/downloads2.aspx',
      'https://www.caixa.gov.br/Downloads/outro/arquivo.pdf',
      'https://www.caixa.gov.br/Downloads/loterias-timemania-outro/arquivo.pdf',
    ]) {
      expect(checkTimemaniaF7Url(url).ok, url).toBe(false);
    }
  });

  it('RECUSA query/fragmento (allowlist de caminho exato)', () => {
    expect(checkTimemaniaF7Url('https://www.caixa.gov.br/site/Paginas/downloads.aspx?x=1').ok).toBe(
      false,
    );
  });

  it('RECUSA traversal (..), credenciais, outros hosts e URL ilegível', () => {
    for (const url of [
      'https://www.caixa.gov.br/Downloads/loterias-timemania/../segredo.pdf',
      'https://usuario@www.caixa.gov.br/Downloads/loterias-timemania/x.pdf',
      'https://evil.example/Downloads/loterias-timemania/x.pdf',
      'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena',
      'nao-e-url',
    ]) {
      expect(checkTimemaniaF7Url(url).ok, url).toBe(false);
    }
  });

  it('o host F7 NÃO entra na allowlist da ingestão da API (isolamento)', () => {
    expect(ALLOWED_HOSTNAMES.has(TIMEMANIA_F7.host)).toBe(false);
  });

  it('o CLIENTE recusa www.caixa.gov.br fora do caminho F7 mesmo com allowlist injetada', async () => {
    const allowed = new Set([...ALLOWED_HOSTNAMES, TIMEMANIA_F7.host]);
    await expect(
      fetchSourceJson('https://www.caixa.gov.br/site/Paginas/index.aspx', {
        allowedHostnames: allowed,
      }),
    ).rejects.toThrow(/allowlist F7/);
    await expect(
      fetchSourceJson('http://www.caixa.gov.br/Downloads/loterias-timemania/x.pdf', {
        allowedHostnames: allowed,
      }),
    ).rejects.toThrow(/HTTPS/);
  });
});
