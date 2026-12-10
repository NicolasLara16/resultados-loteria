import type { Metadata } from 'next';

import { Container } from '@/components/layout/Container';
import { MarcadorDono } from '@/components/ui/MarcadorDono';
import { absoluteUrl } from '@/lib/seo/site';

export const metadata: Metadata = {
  title: 'Contato',
  description:
    'Canal de contato do portal independente de resultados e conferência de loterias CAIXA: sugestões e reportes de erro.',
  alternates: { canonical: absoluteUrl('/contato') },
};

/**
 * Contato FACTUAL (Fase 05 onda 2): sem formulário (nada é enviado ao
 * servidor além da navegação normal); o canal é definido pelo dono.
 */
export default function ContatoPage() {
  return (
    <Container className="py-8 sm:py-12">
      <h1 className="text-2xl font-bold sm:text-3xl">Contato</h1>
      <div className="mt-4 max-w-prose space-y-4 text-text">
        <p>
          Este portal é informativo e não tem cadastro: não há formulário de envio de dados.
          Sugestões e reportes de erro são recebidos pelo canal indicado abaixo.
        </p>
        <p>
          Ao reportar um erro, informe a modalidade, o número do concurso e a página em que ele
          apareceu — isso agiliza a correção.
        </p>
        <h2 className="text-xl font-bold">O que NÃO dá para resolver por aqui</h2>
        <p>
          Este portal não realiza apostas e não intermedia prêmios: dúvidas sobre apostas, prêmios,
          resgate ou bilhetes devem ser tratadas diretamente no canal oficial da CAIXA ou em uma
          casa lotérica credenciada. O comprovante oficial de qualquer prêmio é o bilhete impresso.
        </p>
        <p>
          Para questões de privacidade ou de dados, veja a{' '}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- D67: <Link> puxaria JS de roteamento client para esta página estática (bundle:report estourou o orçamento de institucional); navegação por documento completo, D21 */}
          <a href="/politica-de-privacidade" className="underline">
            Política de Privacidade
          </a>
          .
        </p>

        <MarcadorDono>
          e-mail (ou outro canal público) de contato do portal — sem este canal visível, o item de
          lançamento correspondente fica bloqueado (docs/32).
        </MarcadorDono>
      </div>
    </Container>
  );
}
