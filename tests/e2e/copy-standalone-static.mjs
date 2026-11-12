import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `next build` com `output: standalone` (docs/06 §2) NÃO copia os assets
 * estáticos para .next/standalone/.next/static — e cada rebuild recria a pasta
 * standalone, apagando a cópia anterior. Sem esses assets, o servidor
 * standalone serve páginas sem CSS/JS (hidratação 404), que é exatamente o
 * que causou a regressão dos testes E2E (404 sem lang via #__next_error__,
 * ERR_ABORTED e timeouts de rede).
 *
 * Este helper é executado pelo webServer do Playwright antes de subir o
 * servidor standalone.
 */
const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const src = join(root, '.next', 'static');
const dest = join(root, '.next', 'standalone', '.next', 'static');

if (!existsSync(src)) {
  console.error(
    '[copy-standalone-static] .next/static não existe — rode `npm run build` antes dos E2E.',
  );
  process.exit(1);
}
mkdirSync(dirname(dest), { recursive: true });
cpSync(src, dest, { recursive: true });
console.log(
  '[copy-standalone-static] assets estáticos copiados para .next/standalone/.next/static',
);
