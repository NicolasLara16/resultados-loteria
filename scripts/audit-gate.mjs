/**
 * Gate de auditoria de dependências (docs/00 D25; revisão adm-eng 2026-11-17).
 *
 * Mantém o `npm audit` completo BLOQUEANTE para altos/críticos, com uma
 * única válvula: exceções EXPLÍCITAS, por advisory (GHSA), com justificativa
 * e PRAZO, listadas em `audit-allowlist.json`. Uma exceção só vale se:
 *   1. o advisory NÃO aparece no audit de produção (`--omit=dev`): risco
 *      aceito é sempre dev-only, nunca runtime;
 *   2. o prazo (`expires`, YYYY-MM-DD) não venceu: vencido = gate falha e a
 *      exceção precisa ser reavaliada (nunca renovada em silêncio).
 * Qualquer alto/crítico fora da lista falha o gate. Exceção que não casa
 * mais com nenhum achado é reportada como obsoleta (remover da lista).
 *
 * Sem dependências: só Node (child_process/fs). Uso: `node scripts/audit-gate.mjs`.
 */

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BLOCKING = new Set(['high', 'critical']);

function audit(extraArgs) {
  try {
    return JSON.parse(
      execSync(`npm audit --json ${extraArgs}`, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    );
  } catch (err) {
    // `npm audit` sai com código ≠ 0 quando há achados; o JSON vem no stdout.
    if (err && typeof err.stdout === 'string' && err.stdout.trim().startsWith('{')) {
      return JSON.parse(err.stdout);
    }
    throw err;
  }
}

/** Advisories (GHSA) com severidade, extraídos do `via` de cada pacote. */
function advisories(report) {
  const found = new Map();
  for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
    for (const via of vuln.via ?? []) {
      if (typeof via === 'string' || typeof via.url !== 'string') continue;
      const id = via.url.split('/').pop();
      const entry = found.get(id) ?? {
        id,
        severity: via.severity,
        title: via.title,
        packages: new Set(),
      };
      entry.packages.add(pkg);
      found.set(id, entry);
    }
  }
  return found;
}

const today = new Date().toISOString().slice(0, 10);
const allowlist = JSON.parse(
  readFileSync(new URL('../audit-allowlist.json', import.meta.url), 'utf8'),
);
const allowed = new Map(allowlist.exceptions.map((e) => [e.id, e]));

const full = advisories(audit(''));
const prod = advisories(audit('--omit=dev'));

const failures = [];
const accepted = [];
for (const adv of full.values()) {
  if (!BLOCKING.has(adv.severity)) continue;
  const exception = allowed.get(adv.id);
  if (!exception) {
    failures.push(
      `${adv.id} (${adv.severity}) sem exceção: ${adv.title} [${[...adv.packages].join(', ')}]`,
    );
  } else if (prod.has(adv.id)) {
    failures.push(`${adv.id} aparece em PRODUÇÃO (--omit=dev): exceção dev-only não se aplica`);
  } else if (exception.expires < today) {
    failures.push(`${adv.id}: exceção VENCIDA em ${exception.expires} — reavaliar (docs/00 D25)`);
  } else {
    accepted.push(
      `${adv.id} (${adv.severity}, dev-only, até ${exception.expires}): ${adv.packages.size} pacotes`,
    );
  }
}
for (const id of allowed.keys()) {
  if (!full.has(id)) {
    console.log(
      `audit-gate: exceção obsoleta (nenhum achado): ${id} — remover de audit-allowlist.json`,
    );
  }
}

for (const line of accepted) console.log(`audit-gate: risco aceito ${line}`);
if (failures.length > 0) {
  for (const line of failures) console.error(`audit-gate: FALHA ${line}`);
  process.exit(1);
}
console.log('audit-gate: OK (nenhum alto/crítico fora das exceções dev-only vigentes)');
