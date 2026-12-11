/**
 * Executor do Lighthouse CI com RETENTATIVA por URL (etapa L; docs/18 §3.2).
 *
 * Motivo: o `lhci autorun` aborta a rodada inteira na primeira falha de
 * runtime do Lighthouse. O `NO_NAVSTART` ("trace over your page load") é
 * intermitente no Chrome e não está ligado à página. Este executor:
 *   1. carrega a config (`lighthouserc.cjs` ou `lighthouserc.mobile.cjs`):
 *      URLs, settings, asserções e ambiente do servidor;
 *   2. sobe o servidor standalone UMA vez (mesmo comando da config);
 *   3. coleta URL a URL com `lhci collect --additive`, até 3 tentativas por
 *      URL só em falha de runtime (nunca para "melhorar nota": a asserção
 *      usa a MEDIANA de todas as execuções válidas, X3);
 *   4. roda `lhci assert` com as asserções da config e `lhci upload`
 *      (filesystem) no diretório da config;
 *   5. encerra o servidor.
 *
 * Uso: `node scripts/lhci-run.mjs [lighthouserc.cjs|lighthouserc.mobile.cjs]`.
 * Sem dependências novas; sai com o código do `lhci assert`.
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const configFile = resolve(process.argv[2] ?? 'lighthouserc.cjs');
const config = require(configFile).ci; // a config ajusta process.env (DATA_DIR, SITE_URL, HOSTNAME)
const LHCI = join('node_modules', '@lhci', 'cli', 'src', 'cli.js');
const MAX_TENTATIVAS = 3;

const tmp = mkdtempSync(join(tmpdir(), 'lhci-run-'));
const collectCfg = join(tmp, 'collect.json');
const assertCfg = join(tmp, 'assert.json');
writeFileSync(
  collectCfg,
  JSON.stringify({
    ci: {
      collect: {
        numberOfRuns: config.collect.numberOfRuns,
        settings: config.collect.settings,
      },
    },
  }),
);
writeFileSync(assertCfg, JSON.stringify({ ci: { assert: config.assert } }));

function lhci(args) {
  return spawnSync(process.execPath, [LHCI, ...args], { stdio: 'inherit', env: process.env })
    .status;
}

async function esperarServidor(url, ms = 120_000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`servidor não respondeu em ${url}`);
}

// Servidor SEM shell (o PID é o do próprio node, então o kill o encerra de
// fato; via shell o node filho ficava órfão no Windows). A cópia dos
// estáticos do standalone roda antes, de forma síncrona.
spawnSync(process.execPath, ['tests/e2e/copy-standalone-static.mjs'], { stdio: 'inherit' });
const servidor = spawn(process.execPath, ['.next/standalone/server.js'], {
  stdio: 'ignore',
  env: process.env,
});
let codigo = 1;
try {
  const base = new URL(config.collect.url[0]).origin;
  await esperarServidor(`${base}/api/health`);
  // Limpa só as coletas anteriores (lhr-*), preservando os relatórios já
  // publicados em subdiretórios (ex.: .lighthouseci/desktop e /mobile).
  try {
    for (const f of readdirSync('.lighthouseci')) {
      if (/^(lhr-|assertion-results)/.test(f)) rmSync(join('.lighthouseci', f), { force: true });
    }
  } catch {
    // diretório ainda não existe
  }
  const falhas = [];
  const inicioTotal = Date.now();
  for (const url of config.collect.url) {
    let ok = false;
    const inicioUrl = Date.now();
    for (let t = 1; t <= MAX_TENTATIVAS && !ok; t++) {
      console.log(`lhci-run: ${url} (tentativa ${t}/${MAX_TENTATIVAS})`);
      ok = lhci(['collect', `--config=${collectCfg}`, `--url=${url}`, '--additive']) === 0;
    }
    const decorridoUrl = Math.round((Date.now() - inicioUrl) / 1000);
    if (ok) {
      console.log(
        `lhci-run: OK ${url} em ${decorridoUrl}s (acumulado ${Math.round((Date.now() - inicioTotal) / 1000)}s)`,
      );
    } else {
      falhas.push(url);
      console.error(`lhci-run: FALHA ${url} apos ${decorridoUrl}s`);
    }
  }
  console.log(
    `lhci-run: coleta concluida — ${config.collect.url.length} URLs em ${Math.round((Date.now() - inicioTotal) / 1000)}s`,
  );
  if (falhas.length > 0) {
    console.error(
      `lhci-run: coleta falhou após ${MAX_TENTATIVAS} tentativas: ${falhas.join(', ')}`,
    );
  }
  codigo = lhci(['assert', `--config=${assertCfg}`]);
  lhci(['upload', '--target=filesystem', `--outputDir=${config.upload.outputDir}`]);
  if (falhas.length > 0) codigo = 1;
} finally {
  servidor.kill();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(codigo);
