'use client';

import { useState } from 'react';

import { Card } from '@/components/ui/Card';
import { ExtrasSelector } from './ExtrasSelector';
import { SeuJogoPanel } from './SeuJogoPanel';
import { VolanteCard } from './VolanteCard';
import { VolanteGrid } from './VolanteGrid';
import { type VolanteModalityConfig } from './config';

export interface VolanteBoardProps {
  config: VolanteModalityConfig;
}

/** randomInt sem viés via crypto.getRandomValues (parecer B5; nunca Math.random). */
function randomInt(maxInclusive: number): number {
  const max = Math.floor(0xffffffff / (maxInclusive + 1)) * (maxInclusive + 1);
  const buf = new Uint32Array(1);
  let valor: number;
  do {
    crypto.getRandomValues(buf);
    valor = buf[0] ?? 0;
  } while (valor >= max);
  return valor % (maxInclusive + 1);
}

/**
 * Volante realista por modalidade (docs/11 + parecer B1): vive em
 * `/{loteria}/conferir` (root layout ferramentas). A seleção é 100% cliente;
 * a conferência contra resultado habilita quando as `rules` da modalidade
 * forem integradas (N2/N4) — até lá o botão fica desabilitado e o painel usa
 * o andaime de precificar.ts (removido no PR de habilitação, B5).
 */
export function VolanteBoard({ config }: VolanteBoardProps) {
  const [dezenas, setDezenas] = useState<number[]>([]);
  const [extras, setExtras] = useState<number[]>([]);

  function surpresinha() {
    const sorteadas = new Set(dezenas);
    while (sorteadas.size < config.pick.min) {
      sorteadas.add(randomInt(config.universe.max - config.universe.min) + config.universe.min);
    }
    setDezenas([...sorteadas].sort((a, b) => a - b));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <VolanteCard name={config.name} resumo={config.resumo} themeToken={config.theme.token}>
        {config.blocked && (
          <p
            role="status"
            className="mb-3 rounded-lg border border-warning bg-warning/10 p-2 text-xs text-warning"
          >
            {config.blocked.reason}
          </p>
        )}
        <VolanteGrid
          config={config}
          selected={dezenas}
          disabled={config.blocked !== undefined}
          onToggle={(n) => {
            setDezenas((atual) => {
              if (atual.includes(n)) return atual.filter((d) => d !== n);
              if (atual.length >= config.pick.max) return atual;
              return [...atual, n].sort((a, b) => a - b);
            });
          }}
        />
        {config.extra && !config.blocked && (
          <ExtrasSelector
            extra={config.extra}
            selectedIds={extras}
            labels={(id) => (config.extra?.kind === 'trevos' ? `Trevo ${id}` : `Mês ${id}`)}
            onToggle={(id) => {
              setExtras((atual) => {
                if (atual.includes(id)) return atual.filter((e) => e !== id);
                if (atual.length >= config.extra!.max) return atual;
                return [...atual, id].sort((a, b) => a - b);
              });
            }}
          />
        )}
      </VolanteCard>
      <div className="self-start lg:sticky lg:top-4">
        <SeuJogoPanel
          config={config}
          selected={dezenas}
          trevos={config.extra?.kind === 'trevos' ? extras.length : 0}
          onClear={() => {
            setDezenas([]);
            setExtras([]);
          }}
          onSurpresinha={surpresinha}
        />
        <Card className="mt-4">
          <p className="text-xs text-text-muted">
            A conferência contra o resultado real fica disponível quando as regras desta modalidade
            forem habilitadas. Enquanto isso, o painel calcula apenas o valor da aposta pela tabela
            oficial.
          </p>
        </Card>
      </div>
    </div>
  );
}
