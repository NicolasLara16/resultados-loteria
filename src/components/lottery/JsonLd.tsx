import type { JsonLdObject } from './structured-data';

/**
 * Injeção de dados estruturados (docs/10 §6.3): script estático ld+json.
 * Server-safe; CSP do informativo permite script inline ('unsafe-inline'
 * aceito na D21) — em `/(ferramentas)` este componente não é usado.
 */
export function JsonLd({ data }: { data: JsonLdObject | JsonLdObject[] }) {
  return (
    <script
      type="application/ld+json"
      // JSON de confiança interna (construtores puros acima), sem input do usuário.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
