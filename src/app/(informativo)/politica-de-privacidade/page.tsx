import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';
import { MarcadorDono } from '@/components/ui/MarcadorDono';
import { absoluteUrl } from '@/lib/seo/site';

export const metadata: Metadata = {
  title: 'Política de Privacidade',
  description:
    'Como o portal trata dados: apostas conferidas 100% no navegador (nunca enviadas), sem cookies de rastreamento, sem telemetria e sem anúncios ativos.',
  alternates: { canonical: absoluteUrl('/politica-de-privacidade') },
};

/**
 * Política de privacidade FACTUAL (Fase 05 onda 2, docs/04 §2/§3): descreve
 * exatamente o que o código faz — nada de afirmação ampla de "não coletamos
 * dado algum" (a hospedagem pode registrar logs técnicos, docs/04 §2.6).
 * Sem inventar bases legais/obrigações: o que só o dono pode declarar fica
 * no marcador e EXIGE revisão jurídica antes do lançamento (docs/32).
 */
export default function PoliticaDePrivacidadePage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Política de Privacidade</h1>
      <div className="mt-4 max-w-prose space-y-4 text-text">
        <h2 className="text-xl font-bold">Apostas: nunca saem do seu navegador</h2>
        <p>
          A conferência de apostas roda inteiramente no seu navegador. As dezenas que você marca não
          são enviadas ao servidor do portal, não entram em URLs, não são salvas em cookies,
          armazenamento do navegador ou banco de dados, e não vão para nenhum serviço de terceiros.
        </p>

        <h2 className="text-xl font-bold">Cookies e rastreamento</h2>
        <p>
          O portal não define cookies próprios. Não há rastreamento de navegação, telemetria de
          comportamento ou análises de terceiros. No momento, o portal também não veicula anúncios;
          se isso mudar no futuro, esta política será reescrita antes da mudança.
        </p>

        <h2 className="text-xl font-bold">Registros técnicos do servidor</h2>
        <p>
          Como qualquer site, a infraestrutura de hospedagem do portal pode registrar logs técnicos
          padrão das requisições (por exemplo, endereço IP, data e hora e o navegador usado). O
          aplicativo do portal não guarda esses logs em banco de dados e não os usa para perfilar
          visitantes.
        </p>

        <h2 className="text-xl font-bold">Cadastro</h2>
        <p>
          O portal não tem cadastro: nenhuma conta é criada e nenhum dado pessoal é solicitado para
          usar os resultados ou a conferência.
        </p>

        <MarcadorDono>
          identificação do controlador dos dados (nome ou razão social), e-mail de contato para
          assuntos de privacidade e a revisão jurídica deste texto antes do lançamento — incluindo o
          mapeamento de logs de infraestrutura (finalidades, retenção e direitos do titular)
          conforme a seção 3 do docs/04 do projeto.
        </MarcadorDono>
      </div>
    </Container>
  );
}
