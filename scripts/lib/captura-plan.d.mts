/**
 * Declarações TS para `captura-plan.mjs` (módulo .mjs do operador, fora do
 * build da CLI). Usadas apenas pelos testes unitários em `tests/unit/`.
 */

export interface UrlCheckOk {
  ok: true;
  url: URL;
}
export interface CheckFail {
  ok: false;
  reason: string;
}
export type UrlCheck = UrlCheckOk | CheckFail;
export type ItemCheck = { ok: true } | CheckFail;

export interface BodyReadResult {
  tooBig: boolean;
  bytes: number;
  body: string;
  error?: string;
}

export declare const ALLOWED_HOSTS: ReadonlySet<string>;
export declare const ALLOWED_PATH_PREFIXES: Readonly<Record<string, readonly string[]>>;
export declare const DEFAULT_MAX_BYTES: number;
export declare function validatePlanUrl(value: unknown): UrlCheck;
export declare function validatePlanItem(item: unknown): ItemCheck;
export declare function collectBodyWithLimit(
  body: unknown,
  maxBytes: number,
): Promise<BodyReadResult>;
