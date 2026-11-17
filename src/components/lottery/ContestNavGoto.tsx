'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export interface ContestNavGotoProps {
  firstContest: number;
  lastContest: number;
  baseUrl: string;
}

/** Validação pura do campo: inteiro inteiro dentro da faixa [first, last]. */
export function parseConcursoValido(
  bruto: FormDataEntryValue | null,
  firstContest: number,
  lastContest: number,
): number | null {
  const texto = String(bruto ?? '').trim();
  const valor = Number(texto);
  if (texto === '' || !Number.isInteger(valor) || valor < firstContest || valor > lastContest) {
    return null;
  }
  return valor;
}

/**
 * Campo "Ir para concurso" (docs/10 §3.5): valida a faixa [first, last] antes
 * de navegar; erro anunciado em região aria-live="polite". Navega dentro do
 * informativo via router.push — D21 proíbe router apenas para /conferir,
 * destino que este componente nunca usa.
 */
export function ContestNavGoto({ firstContest, lastContest, baseUrl }: ContestNavGotoProps) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const valor = parseConcursoValido(data.get('concurso'), firstContest, lastContest);
    if (valor === null) {
      setErro(`Informe um concurso entre ${firstContest} e ${lastContest}.`);
      return;
    }
    setErro(null);
    form.reset();
    router.push(`${baseUrl}/${valor}`);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-start gap-2">
      <label htmlFor="contestnav-goto" className="text-sm text-text-muted">
        Ir para concurso
      </label>
      <div className="flex items-center gap-2">
        <input
          id="contestnav-goto"
          name="concurso"
          type="number"
          inputMode="numeric"
          min={firstContest}
          max={lastContest}
          step={1}
          aria-describedby={erro ? 'contestnav-goto-erro' : undefined}
          className="h-11 w-28 rounded-lg border border-border bg-surface px-3 text-base tabular-nums text-text"
        />
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-surface-muted"
        >
          Ir
        </button>
      </div>
      <p aria-live="polite" id="contestnav-goto-erro" className="basis-full text-sm text-danger">
        {erro}
      </p>
    </form>
  );
}
