/**
 * Helpers de formatação puros da UI (docs/09 P7, docs/10 §3.4):
 * - datas são SEMPRE strings `YYYY-MM-DD`; nunca `new Date` na UI (fuso UTC
 *   viraria o dia anterior);
 * - valores monetários chegam em CENTAVOS inteiros (D27) e são formatados
 *   dividindo por 100, sem aritmética de ponto flutuante fora da divisão.
 */

/** `6` → `"06"` (D13: padStart é responsabilidade exclusiva da UI). */
export function padDezena(n: number): string {
  return String(n).padStart(2, '0');
}

/** `78726100` (centavos) → `"R$ 787.261,00"`. */
export function formatBRLFromCents(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

/** Inteiro com agrupamento pt-BR: `1687` → `"1.687"`. */
export function formatInt(n: number): string {
  return new Intl.NumberFormat('pt-BR').format(n);
}

/** `"2025-09-13"` → `"13/09/2025"` (split puro, sem Date — P7). */
export function formatDateBR(iso: string): string {
  const partes = iso.split('-');
  if (partes.length !== 3) return iso;
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
}

/* ─── Data-hora BRT (UpdateStatus, docs/17 §3.2 / docs/18 §7.4) ───────────────
 * O carimbo do status/snapshot vem como ISO 8601 COM fuso explícito
 * (ex.: `2026-11-17T20:10:05-03:00`). A conversão para o relógio de Brasília
 * (-03:00) é ARITMÉTICA PURA de strings/inteiros (algoritmo civil de
 * Hinnant): nenhum `new Date`, nenhum relógio do request (P7; docs/18 §7.4 —
 * o HTML é cacheado e o carimbo tem de ser do dado, não da visita).
 */

const RE_DATA_HORA =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

/** Minutos de deslocamento do fuso escrito (`Z`/ausente → 0; `-03:00` → -180). */
function offsetMinutos(fuso: string | undefined): number {
  if (fuso === undefined || fuso === 'Z') return 0;
  const sinal = fuso.startsWith('-') ? -1 : 1;
  const hh = Number(fuso.slice(1, 3));
  const mm = Number(fuso.slice(4, 6));
  return sinal * (hh * 60 + mm);
}

/** Dias da era civil → data civil (algoritmo de Hinnant, puro, sem Date). */
function civilDeDias(z: number): { ano: number; mes: number; dia: number } {
  const deslocado = z + 719_468;
  const era = Math.floor(deslocado / 146_097);
  const doe = deslocado - era * 146_097; // [0, 146096]
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365,
  );
  const anoBase = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const dia = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mes = mp < 10 ? mp + 3 : mp - 9;
  return { ano: anoBase + (mes <= 2 ? 1 : 0), mes, dia };
}

/** Data civil → dias da era civil (inverso de civilDeDias, puro). */
function diasDeCivil(ano: number, mes: number, dia: number): number {
  const anoAdj = mes <= 2 ? ano - 1 : ano;
  const era = Math.floor(anoAdj / 400);
  const yoe = anoAdj - era * 400;
  const mp = mes <= 2 ? mes + 9 : mes - 3;
  const doy = Math.floor((153 * mp + 2) / 5) + dia - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146_097 + doe - 719_468;
}

interface InstanteBRT {
  ano: number;
  mes: number;
  dia: number;
  hh: number;
  mm: number;
}

/**
 * Instante ISO (com fuso) → pare data/hora no RELÓGIO de Brasília (-03:00).
 * Fuso ausente: assume-se que o carimbo já está em BRT (o worker grava com
 * fuso; docs/17 §2.4). `null` se a entrada não for ISO data-hora.
 */
function instanteBRT(iso: string): InstanteBRT | null {
  const match = RE_DATA_HORA.exec(iso);
  if (!match) return null;
  const [, ano, mes, dia, hh, mm, , fuso] = match;
  if (ano === undefined || mes === undefined || dia === undefined) return null;
  // Sem fuso escrito: assume-se que o carimbo JÁ está em BRT (o worker grava
  // com fuso explícito, docs/17 §2.4) — não deslocamos um stamp ambíguo.
  const brt =
    diasDeCivil(Number(ano), Number(mes), Number(dia)) * 1440 +
    Number(hh) * 60 +
    Number(mm) -
    (fuso === undefined ? 0 : offsetMinutos(fuso)) -
    (fuso === undefined ? 0 : 180);
  const dias = Math.floor(brt / 1440);
  const minutos = brt - dias * 1440;
  const civil = civilDeDias(dias);
  return {
    ano: civil.ano,
    mes: civil.mes,
    dia: civil.dia,
    hh: Math.floor(minutos / 60),
    mm: minutos % 60,
  };
}

function dois(n: number): string {
  return String(n).padStart(2, '0');
}

/** ISO com fuso → `"17/11/2026 às 20:10"` (relógio de Brasília, puro). */
export function formatDateTimeBRT(iso: string): string {
  const brt = instanteBRT(iso);
  if (!brt) return iso;
  return `${dois(brt.dia)}/${dois(brt.mes)}/${brt.ano} às ${dois(brt.hh)}:${dois(brt.mm)}`;
}

/** ISO com fuso → `"17/11 às 20:10"` (versão curta dos cards da Home). */
export function formatDataHoraCurtaBRT(iso: string): string {
  const brt = instanteBRT(iso);
  if (!brt) return iso;
  return `${dois(brt.dia)}/${dois(brt.mes)} às ${dois(brt.hh)}:${dois(brt.mm)}`;
}
