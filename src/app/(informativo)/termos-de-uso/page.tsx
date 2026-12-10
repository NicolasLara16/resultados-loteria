import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';
import { MarcadorDono } from '@/components/ui/MarcadorDono';
import { absoluteUrl } from '@/lib/seo/site';

export const metadata: Metadata = {
  title: 'Termos de Uso',
  description:
    'Condições de uso do portal independente de resultados e conferência de loterias CAIXA: sem apostas, sem vínculo com a CAIXA e sempre confira no canal oficial.',
  alternates: { canonical: absoluteUrl('/termos-de-uso') },
};

/**
 * Termos de uso FACTUAIS (Fase 05 onda 2): descreve o que o portal é e o
 * que NÃO é, sem inventar obrigação legal. O que depende de decisão do dono
 * (responsável, jurisdição) fica no marcador e exige revisão jurídica
 * (docs/32).
 */
export default function TermosDeUsoPage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Termos de Uso</h1>
      <div className="mt-4 max-w-prose space-y-4 text-text">
        <h2 className="text-xl font-bold">O que este portal é</h2>
        <p>
          Um serviço independente e gratuito de consulta a resultados das loterias da CAIXA e de
          conferência de apostas no navegador. Não exige cadastro.
        </p>

        <h2 className="text-xl font-bold">O que este portal NÃO é</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Não realiza apostas, não vende bilhetes e não intermedia jogos — o comprovante oficial
            de qualquer prêmio é o bilhete impresso em casa lotérica credenciada.
          </li>
          <li>
            Não tem vínculo com a CAIXA: é um portal independente, sem relação oficial com a Caixa
            Econômica Federal.
          </li>
          <li>
            Não substitui o canal oficial: as informações aqui podem demorar para atualizar ou
            conter erros. Confira sempre o resultado no canal oficial da CAIXA antes de tomar
            qualquer decisão.
          </li>
        </ul>

        <h2 className="text-xl font-bold">Menores de 18 anos e jogo responsável</h2>
        <p>
          As loterias da CAIXA são vedadas a menores de 18 anos. Se aposta, aposte com
          responsabilidade: jogo é entretenimento, e o portal é apenas informativo.
        </p>

        <MarcadorDono>
          identificação do responsável pelo portal e, se for usar termos contratuais completos,
          jurisdição/lei aplicável — este texto exige revisão jurídica antes do lançamento.
        </MarcadorDono>
      </div>
    </Container>
  );
}
