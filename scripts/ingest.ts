/**
 * CLI de ingestão (docs/09 §4, D22/D26): ÚNICO caminho de ingestão, sem
 * endpoint HTTP. Execução agendada (Coolify): `node dist/cli/scripts/ingest.js
 * <comando> --lottery=megasena`. Local: `npm run ingest -- <comando> --`.
 *
 * Comandos: auto | latest | contest | backfill | refresh-partial | reconcile |
 *           verify | unlock (operador) | tick --all | daemon (worker, A5)
 * Flags:    --lottery=<id> (allowlist, obrigatória, exceto tick/daemon) ·
 *           --dry-run · --data-dir=<abs> (default $DATA_DIR) ·
 *           --now=<ISO> (só teste) · --number=N (contest) ·
 *           --from-api --start=A --end=B (backfill) ·
 *           --force --expect-token=<token> (unlock, docs/09 §4.2) ·
 *           tick/daemon: --all (habilitadas) | --all-data (todas com bloco
 *           de dados) | --lottery=<id> — padrão do worker: listEnabled()
 *           (docs/17 §6.2)
 *
 * Códigos de saída (docs/09 §4.5): 0 ok · 2 fontes falharam · 3 payload
 * rejeitado/dado oficial alterado · 4 snapshot corrompido · 5 lock ocupado ·
 * 64 uso inválido (recusa do `unlock` sem --force/--expect-token ou com dono
 * vivo no mesmo host; o 5 também cobre token divergente no unlock). stdout: uma linha JSON por evento; a última é
 * `ingest.summary`.
 */

import {
  BACKFILL_MAX_CONTESTS,
  EXIT_PAYLOAD_REJECTED,
  EXIT_SNAPSHOT_CORRUPT,
  EXIT_USAGE,
  runAuto,
  runBackfill,
  runContest,
  runLatest,
  runReconcile,
  runRefreshPartial,
  runUnlock,
  runVerify,
  type CliOptions,
} from '../src/data/ingest/run';
import { runDaemon, runTick, type TickOptions } from '../src/data/ingest/tick';
import { listWithData, listEnabled } from '../src/lotteries/core/registry';
import type { LotteryId } from '../src/lotteries/core/types';

const ALLOWED_LOTTERIES: ReadonlySet<string> = new Set(listWithData().map((m) => m.id));

function failUsage(message: string): number {
  process.stderr.write(
    `${JSON.stringify({
      ts: new Date().toISOString(),
      level: 'error',
      event: 'ingest.usage',
      message,
    })}\n`,
  );
  return EXIT_USAGE;
}

function parseArgs(argv: readonly string[]): {
  command: string;
  flags: Map<string, string | boolean>;
} {
  const [command = '', ...rest] = argv;
  const flags = new Map<string, string | boolean>();
  for (const arg of rest) {
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq === -1) {
        flags.set(arg.slice(2), true);
      } else {
        flags.set(arg.slice(2, eq), arg.slice(eq + 1));
      }
    }
  }
  return { command, flags };
}

async function main(argv: readonly string[]): Promise<number> {
  const { command, flags } = parseArgs(argv);
  const commands = new Set([
    'auto',
    'latest',
    'contest',
    'backfill',
    'refresh-partial',
    'reconcile',
    'verify',
    'unlock',
    'tick',
    'daemon',
  ]);
  if (!commands.has(command)) {
    return failUsage(`comando inválido: "${command}". Use: ${[...commands].join(' | ')}`);
  }
  const lotteryFlag = flags.get('lottery');
  // A5: `tick`/`daemon` trabalham por CONJUNTO de modalidades (listEnabled
  // por padrão), então `--lottery` só é obrigatório nos comandos de uma
  // modalidade só (docs/09 §4.2).
  const isWorkerCommand = command === 'tick' || command === 'daemon';
  if (
    !isWorkerCommand &&
    (typeof lotteryFlag !== 'string' || !ALLOWED_LOTTERIES.has(lotteryFlag))
  ) {
    return failUsage(`--lottery obrigatório e na allowlist (${[...ALLOWED_LOTTERIES].join(', ')})`);
  }
  const dataDirFlag = flags.get('data-dir');
  const envDir = process.env.DATA_DIR;
  const dataDir = typeof dataDirFlag === 'string' ? dataDirFlag : (envDir ?? './.data');
  const dryRun = flags.get('dry-run') === true;
  const nowFlag = flags.get('now');
  const options: CliOptions = {
    dataDir,
    lottery: lotteryFlag as LotteryId,
    dryRun,
    nowIso: typeof nowFlag === 'string' ? nowFlag : undefined,
  };

  // A5 (docs/17 §2.1/§3.1): worker de ingestão. Padrão = só as HABILITADAS
  // (`listEnabled()`; escolha registrada em docs/17 §6.2 — a Dupla Sena,
  // Timemania e Dia de Sorte, enabled:false, NÃO são ingeridas pelo daemon
  // por padrão). `--all-data` amplia para `listWithData()`; `--lottery=<id>`
  // atinge UMA modalidade (allowlist = listWithData, D44). Backfill (D36)
  // permanece SUSPENSO: nada aqui roda histórico.
  // Revisão adm-eng: `--lottery` inválido em tick/daemon é USO INVÁLIDO
  // (nunca cair em silêncio no conjunto padrão).
  const workerLottery = flags.get('lottery');
  if (
    isWorkerCommand &&
    workerLottery !== undefined &&
    (typeof workerLottery !== 'string' || !ALLOWED_LOTTERIES.has(workerLottery))
  ) {
    return failUsage(`--lottery inválido (allowlist: ${[...ALLOWED_LOTTERIES].join(', ')})`);
  }
  function tickLotteries(): LotteryId[] {
    const allData = flags.get('all-data') === true;
    const lotteryOverride = flags.get('lottery');
    if (typeof lotteryOverride === 'string' && ALLOWED_LOTTERIES.has(lotteryOverride)) {
      return [lotteryOverride as LotteryId];
    }
    return allData ? listWithData().map((m) => m.id) : listEnabled().map((m) => m.id);
  }

  try {
    switch (command) {
      case 'tick': {
        const all = flags.get('all') === true;
        const allData = flags.get('all-data') === true;
        const lotteryOverride = flags.get('lottery');
        if (!all && !allData && typeof lotteryOverride !== 'string') {
          return failUsage(
            'tick exige --all (habilitadas), --all-data (todas com bloco de dados) ou --lottery=<id>',
          );
        }
        const lotteries = tickLotteries();
        if (lotteries.length === 0) {
          return failUsage('nenhuma modalidade elegível para ingerir');
        }
        const tickOptions: TickOptions = {
          dataDir,
          lotteries,
          dryRun,
        };
        return await runTick(tickOptions);
      }
      case 'daemon': {
        const lotteries = tickLotteries();
        if (lotteries.length === 0) {
          return failUsage('nenhuma modalidade elegível para ingerir');
        }
        const tickOptions: TickOptions = { dataDir, lotteries };
        return await runDaemon(tickOptions);
      }
      case 'auto':
        return await runAuto(options);
      case 'latest':
        return await runLatest(options);
      case 'contest': {
        const numberFlag = flags.get('number');
        const contest = typeof numberFlag === 'string' ? Number(numberFlag) : NaN;
        if (!Number.isInteger(contest) || contest < 1 || contest > 999_999) {
          return failUsage('--number=N obrigatório (1–999999) para contest');
        }
        return await runContest(options, contest);
      }
      case 'refresh-partial':
        return await runRefreshPartial(options);
      case 'reconcile':
        return await runReconcile(options);
      case 'verify':
        return await runVerify(options);
      case 'unlock':
        return await runUnlock(options, {
          force: flags.get('force') === true,
          expectToken:
            typeof flags.get('expect-token') === 'string'
              ? (flags.get('expect-token') as string)
              : undefined,
        });
      case 'backfill': {
        if (flags.get('from-api') !== true) {
          return failUsage('backfill exige --from-api (D30: sem parser XLSX)');
        }
        const start = Number(flags.get('start'));
        const end = Number(flags.get('end'));
        if (!Number.isInteger(start) || !Number.isInteger(end)) {
          return failUsage('backfill exige --start=A --end=B');
        }
        // Teto N=50 por execução (janela do manager; D36): uso inválido → 64.
        if (end - start + 1 > BACKFILL_MAX_CONTESTS) {
          return failUsage(
            `janela de backfill (end − start + 1 = ${end - start + 1}) excede o teto de ${BACKFILL_MAX_CONTESTS} concursos por execução: divida em execuções de até ${BACKFILL_MAX_CONTESTS}`,
          );
        }
        return await runBackfill(options, start, end);
      }
      default:
        return failUsage(`comando inválido: "${command}"`);
    }
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'EACCES' || code === 'EPERM') {
      process.stderr.write(
        `${JSON.stringify({ ts: new Date().toISOString(), level: 'error', event: 'ingest.io', message: String(err) })}\n`,
      );
      return EXIT_SNAPSHOT_CORRUPT;
    }
    process.stderr.write(
      `${JSON.stringify({ ts: new Date().toISOString(), level: 'error', event: 'ingest.unexpected', message: String(err).slice(0, 300) })}\n`,
    );
    return EXIT_PAYLOAD_REJECTED;
  }
}

// Entrypoint compatível com CommonJS (docs/09 §4): `tsc -p tsconfig.cli.json`
// emite CJS, onde top-level await não existe (TS1309). O `process.exitCode`
// preserva os códigos de saída do contrato (docs/09 §4.5) sem `process.exit`
// imediato (deixa o stdout/stderr fluir). O `main` já captura os erros internos;
// o `.catch` cobre apenas falha ANTES do try (ex.: parseArgs) com o mesmo
// formato de evento e o código 3 (payload rejeitado/inesperado).
main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    process.stderr.write(
      `${JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event: 'ingest.unexpected',
        message: String(err).slice(0, 300),
      })}\n`,
    );
    process.exitCode = EXIT_PAYLOAD_REJECTED;
  });
