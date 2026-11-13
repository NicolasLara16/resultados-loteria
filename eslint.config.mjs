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

/**
 * Pastas do conferidor (Client Components que manipulam a aposta, D21/P1). A pasta
 * real é `components/confere/`; `volante/` vem do docs/11; `conferidor/` é o nome
 * original do docs/06. Todas recebem as mesmas regras (sem next/link, ads, analytics
 * e sem src/data).
 */
const CONFERIDOR_DIRS = [
  'src/components/conferidor',
  'src/components/confere',
  'src/components/volante',
];
const CONFERIDOR_GLOBS = CONFERIDOR_DIRS.map((d) => `${d}/**/*.{ts,tsx}`);

const ADS_PATTERNS = [
  '@/components/ads',
  '@/components/ads/*',
  '**/components/ads',
  '**/components/ads/*',
];

/**
 * Código alcançável pela CLI de ingestão (docs/09 §2.1/§4.1, D26): compilado por
 * tsconfig.cli.json para CommonJS, então NÃO pode usar o alias "@/" (tsc não o
 * reescreve) nem "server-only" (lança fora do Next).
 */
const CLI_IMPORT_PATTERNS = [
  {
    group: ['@/*'],
    message: 'D26: código da CLI usa só imports relativos (sem o alias "@/").',
  },
];
const CLI_IMPORT_PATHS = [
  {
    name: 'server-only',
    message: 'D26: "server-only" lança fora do Next; só src/data/service.ts pode usá-lo.',
  },
];

/** docs/09 §2.1: Client Components nunca importam a camada de dados do servidor. */
const CLIENT_DATA_RULE = {
  selector:
    "Program:has(> ExpressionStatement[directive='use client']) ImportDeclaration[source.value=/(^@.data([^a-z0-9_-]|$))|(^[.].*[^a-z0-9_-]data([^a-z0-9_-]|$))/]",
  message: 'docs/09 §2.1: Client Components não importam src/data (camada só do servidor).',
};

/**
 * docs/00 §3.3 + revisão do L3: o Client Component do conferidor importa SÓ as
 * regras puras (`lotteries/<mod>/rules`). O registry, o índice do módulo, o
 * schema e o adapter arrastam zod e a ingestão para o bundle do navegador.
 * docs/12 §4.1 (D32): idem para as fábricas Zod `core/caixa-schema` e `core/adapt-common`.
 */
const CLIENT_LOTTERY_SERVER_RULE = {
  selector:
    "Program:has(> ExpressionStatement[directive='use client']) ImportDeclaration[importKind!='type'][source.value=/lotteries.core.registry$|lotteries.[a-z-]+(.index)?$|lotteries.[a-z-]+.(schema|adapter)$|lotteries.core.(caixa-schema|adapt-common)$/]",
  message:
    'docs/00 §3.3: Client Components importam só lotteries/<mod>/rules (nunca registry, índice do módulo, schema ou adapter).',
};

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
      'dist/**',
      '.data/**',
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
    rules: {
      'no-restricted-syntax': [
        'error',
        ...d21NavigationRules,
        CLIENT_DATA_RULE,
        CLIENT_LOTTERY_SERVER_RULE,
      ],
    },
  },

  // D21 — root layout (ferramentas) e conferidor: zero terceiros e nada de next/link.
  {
    files: ['src/app/(ferramentas)/**/*.{ts,tsx}', ...CONFERIDOR_GLOBS],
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
        ...CONFERIDOR_DIRS.map((pattern) => ({ type: 'conferidor', pattern })),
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
              disallow: { to: { element: { type: 'ads' } } },
              message: 'D21: o conferidor não importa anúncios.',
            },
            {
              // O page.tsx (Server Component) de (ferramentas) lê o Draw via
              // src/data/service (SSR, docs/09 §6); o Client Component do
              // conferidor (components/conferidor) nunca importa a camada de dados.
              from: { element: { type: 'conferidor' } },
              disallow: { to: { element: { type: 'data' } } },
              message: 'docs/09 §2.1: o conferidor (cliente) não importa src/data.',
            },
            {
              from: { element: { type: 'data' } },
              disallow: {
                to: {
                  element: {
                    types: ['ads', 'conferidor', 'app-ferramentas', 'app-informativo', 'app-api'],
                  },
                },
              },
              message: 'docs/09 §2.1: src/data não depende de app/UI.',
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
          paths: CLI_IMPORT_PATHS,
          patterns: [
            {
              group: ['next', 'next/*', 'react', 'react-dom'],
              message: 'docs/06: src/lotteries não depende de Next/React.',
            },
            ...CLI_IMPORT_PATTERNS,
          ],
        },
      ],
    },
  },

  // D26: código da CLI (scripts/ e src/data, exceto o service do Next) — sem "@/",
  // sem "server-only" e sem Next/React.
  {
    files: ['scripts/**/*.ts', 'src/data/**/*.ts'],
    ignores: ['src/data/service.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: CLI_IMPORT_PATHS,
          patterns: [
            {
              group: ['next', 'next/*', 'react', 'react-dom'],
              message: 'D26: o código da CLI não depende de Next/React.',
            },
            ...CLI_IMPORT_PATTERNS,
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
      ...CONFERIDOR_GLOBS,
      'src/app/**/not-found.tsx',
      'src/app/global-not-found.tsx',
    ],
    rules: { '@next/next/no-html-link-for-pages': 'off' },
  },

  prettier,
];

export default config;
