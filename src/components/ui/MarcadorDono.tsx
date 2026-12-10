/**
 * Marcador VISÍVEL de conteúdo pendente do dono (Fase 05 onda 2): os textos
 * jurídicos/institucionais não inventam dados — o que só o dono pode
 * declarar fica explicito aqui e é item CRÍTICO do checklist de lançamento
 * (docs/32). Ao preencher, o dono REMOVE o marcador da página E a asserção
 * de marcador no teste unitário da página.
 */
export function MarcadorDono({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-6 rounded-xl border-2 border-dashed border-border bg-surface-muted p-4 text-sm text-text-muted">
      <strong className="font-semibold text-text">[PREENCHER PELO DONO]:</strong> {children}
    </div>
  );
}
