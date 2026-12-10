import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';
import { MarcadorDono } from '@/components/ui/MarcadorDono';
import { absoluteUrl } from '@/lib/seo/site';

export const metadata: Metadata = {
  title: 'Sobre',
  description:
    'Portal independente de resultados e conferência de loterias CAIXA: fontes oficiais identificadas, conferência 100% no navegador, gratuito e sem cadastro.',
  alternates: { canonical: absoluteUrl('/sobre') },
};

const MODALIDADES = ['Mega-Sena', 'Lotofácil', 'Quina', 'Lotomania'];

/**
 * Página institucional "Sobre" com fontes/metodologia (Fase 05 onda 2,
 * docs/32): texto simples e factual — nada de promessa além do que o código
 * faz (docs/04 §2.6: não afirmar "não coletamos nada").
 */
export default function SobrePage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Sobre</h1>
      <div className="mt-4 max-w-prose space-y-4 text-text">
        <p>
          Este portal é um serviço independente de consulta a resultados das loterias da CAIXA e de
          conferência de apostas. É gratuito, não exige cadastro e não realiza apostas.
        </p>
        <p>Hoje cobre {MODALIDADES.join(', ')}.</p>

        <h2 className="text-xl font-bold">De onde vêm os resultados</h2>
        <p>
          Os resultados são coletados por um serviço de ingestão a partir das fontes oficiais da
          CAIXA. Os endereços das fontes são fixados no código do portal (não configuráveis) e cada
          página de resultado exibe a fonte usada (selo “Fonte oficial: CAIXA” ou “Fonte oficial:
          XLSX da CAIXA”) junto com a data de coleta.
        </p>
        <p>
          Antes de publicar, cada sorteio passa por validação de esquema: se a fonte vier incompleta
          ou inválida, o portal não publica número inventado — a página informa o estado real
          (aguardando resultado, atualização pendente ou rateio em apuração).
        </p>

        <h2 className="text-xl font-bold">Como funciona a conferência</h2>
        <p>
          A conferência de apostas roda inteiramente no seu navegador: as dezenas que você marca não
          são enviadas, nem armazenadas, pelo portal. Consulte a{' '}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D67: <Link> puxaria JS de roteamento client para esta página estática (bundle:report estourou o orçamento de institucional); navegação por documento completo, D21 */}
          <a href="/politica-de-privacidade" className="underline">
            Política de Privacidade
          </a>{' '}
          para os detalhes.
        </p>
        <p>
          O comprovante oficial de qualquer prêmio é o bilhete impresso em casa lotérica
          credenciada. Confira sempre também no canal oficial da CAIXA.
        </p>

        <MarcadorDono>
          identificação do responsável pelo portal (nome ou razão social) e, se aplicável, dados de
          registro.
        </MarcadorDono>
      </div>
    </Container>
  );
}
