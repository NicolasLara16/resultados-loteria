// ESLint flat config (ESLint 9). Next 16 não tem mais `next lint`: roda `eslint .`.
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import jsxA11y from 'eslint-plugin-jsx-a11y';

/** Destinos que exigem navegação de DOCUMENTO completa (D21). */
// esquery não aceita "/" dentro de regex: casa a palavra "conferir" isolada
// (pega "/conferir", "/mega-sena/conferir?concurso=1"; ignora "conferir-x").
const CONFERIR_RE = '/conferir(?![a-z0-9-])/';

const d21NavigationRules = [
  {
    selector: `JSXOpeningElement[name.name='Link'] > JSXAttribute[name.name='href'] Literal[value=${CONFERIR_RE}]`,
    message: 'D21: links para /conferir devem ser <a href> (recarga completa), nunca next/link.',
  },
  {
    selector: `JSXOpeningElement[name.name='Link'] > JSXAttribute[name.name='href'] TemplateElement[value.raw=${CONFERIR_RE}]`,
    message: 'D21: links para /conferir devem ser <a href> (recarga completa), nunca next/link.',
  },
  {
    selector: `CallExpression[callee.property.name=/^(push|replace|prefetch)$/] Literal[value=${CONFERIR_RE}]`,
    message: 'D21: não navegue para /conferir via router (transição cliente). Use <a href>.',
  },
  {
    selector: `CallExpression[callee.property.name=/^(push|replace|prefetch)$/] TemplateElement[value.raw=${CONFERIR_RE}]`,
    message: 'D21: não navegue para /conferir via router (transição cliente). Use <a href>.',
  },
  {
    selector: `CallExpression[callee.name=/^(redirect|permanentRedirect)$/] Literal[value=${CONFERIR_RE}]`,
    message: 'D21: redirect para /conferir só como HTTP 307/308 em next.config (redirects).',
  },
  {
    selector: `CallExpression[callee.name=/^(redirect|permanentRedirect)$/] TemplateElement[value.raw=${CONFERIR_RE}]`,
    message: 'D21: redirect para /conferir só como HTTP 307/308 em next.config (redirects).',
  },
];

const ADS_PATTERNS = [
  '@/components/ads',
  '@/components/ads/*',
  '**/components/ads',
  '**/components/ads/*',
];

const config = [
  {
    ignores: [
      '.next/**',
      'out/**',
      'build/**',
      'coverage/**',
      'node_modules/**',
      'graphify-out/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,

  // Acessibilidade: o plugin jsx-a11y já vem registrado pelo eslint-config-next;
  // aqui elevamos para o conjunto "strict" de regras.
  {
    files: ['**/*.{jsx,tsx}'],
    rules: { ...jsxA11y.flatConfigs.strict.rules },
  },

  // D21 — navegação para o conferidor sempre por documento completo (todo o código).
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...d21NavigationRules] },
  },

  // D21 — root layout (ferramentas) e conferidor: zero terceiros e nada de next/link.
  {
    files: ['src/app/(ferramentas)/**/*.{ts,tsx}', 'src/components/conferidor/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'next/link',
              message: 'D21: no conferidor, links de saída são <a href> (documento completo).',
            },
            { name: 'next/script', message: 'D21: nenhum script extra/terceiro no conferidor.' },
          ],
          patterns: [
            {
              group: ADS_PATTERNS,
              message: 'D21: components/ads é proibido em (ferramentas) e no conferidor.',
            },
            {
              group: [
                '@/components/analytics',
                '@/components/analytics/*',
                '**/analytics',
                '**/analytics/*',
              ],
              message: 'D21: analytics/telemetria proibidos no conferidor.',
            },
          ],
        },
      ],
    },
  },

  // Arquitetura (docs/06 §1, regras de fronteira) com eslint-plugin-boundaries.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { typescript: { alwaysTryTypes: true } },
      'boundaries/elements': [
        // Parênteses de route group são sintaxe de glob (extglob): precisam de escape.
        { type: 'app-ferramentas', pattern: String.raw`src/app/\(ferramentas\)` },
        { type: 'app-informativo', pattern: String.raw`src/app/\(informativo\)` },
        { type: 'app-api', pattern: 'src/app/api' },
        { type: 'lotteries', pattern: 'src/lotteries' },
        { type: 'data', pattern: 'src/data' },
        { type: 'ads', pattern: 'src/components/ads' },
        { type: 'conferidor', pattern: 'src/components/conferidor' },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'allow',
          policies: [
            {
              from: { element: { types: ['app-ferramentas', 'conferidor'] } },
              disallow: { to: { element: { types: ['ads', 'data'] } } },
              message: 'D21: o conferidor não importa anúncios nem a camada de dados do servidor.',
            },
            {
              from: { element: { type: 'lotteries' } },
              disallow: {
                to: {
                  element: {
                    types: [
                      'data',
                      'ads',
                      'conferidor',
                      'app-ferramentas',
                      'app-informativo',
                      'app-api',
                    ],
                  },
                },
              },
              message: 'docs/06: src/lotteries é domínio puro.',
            },
          ],
        },
      ],
    },
  },

  // Domínio puro: sem next/react.
  {
    files: ['src/lotteries/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['next', 'next/*', 'react', 'react-dom'],
              message: 'docs/06: src/lotteries não depende de Next/React.',
            },
          ],
        },
      ],
    },
  },

  // D21: no conferidor e nas páginas 404 (que podem cruzar root layouts), a navegação
  // é SEMPRE <a href> (documento completo); a regra do Next que exige <Link> não se aplica.
  // Nas páginas informativas ela continua ativa: cada <a> para /conferir leva uma
  // diretiva de desativação pontual com justificativa "D21", auditável por grep.
  {
    files: [
      'src/app/(ferramentas)/**/*.{ts,tsx}',
      'src/components/conferidor/**/*.{ts,tsx}',
      'src/app/**/not-found.tsx',
      'src/app/global-not-found.tsx',
    ],
    rules: { '@next/next/no-html-link-for-pages': 'off' },
  },

  prettier,
];

export default config;
