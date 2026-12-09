/* eslint-disable @typescript-eslint/no-require-imports -- config CommonJS do LHCI */
/**
 * Lighthouse CI no perfil MOBILE (etapa L, docs/18 §4 linha 15): mesma config
 * de lighthouserc.cjs com PORTAL_LH_PERFIL=mobile (sem dependência nova para env).
 */
process.env.PORTAL_LH_PERFIL = 'mobile';
module.exports = require('./lighthouserc.cjs');
