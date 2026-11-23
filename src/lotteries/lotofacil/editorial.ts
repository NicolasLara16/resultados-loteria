/**
 * Conteúdo editorial factual da Lotofácil (Etapa 4B; docs/19 §2, docs/18 §8.1/§8.3).
 *
 * - Números exclusivamente via `facts.ts` (V1, docs/07 §15.3) ou `rules.ts`.
 * - Fato bloqueado (LF-11 dias/horários) omitido conforme X2/D64.
 * - `published` é derivado determinístico em `evaluatePublication`.
 */

import type { EditorialInput } from '../core/editorial';

export const lotofacilEditorial: EditorialInput = {
  lottery: 'lotofacil',
  paginas: {
    hub: {
      titulo: 'Lotofácil: último sorteio e resumo das regras',
      descricao:
        'Acompanhe as dezenas sorteadas da Lotofácil, prêmios fixos e rateio variável, preço base verificado e ferramentas de conferência.',
      secoes: [
        {
          titulo: 'Características principais da matriz reduzida',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Diferentemente das loterias de cartela extensa, a Lotofácil concentra suas apostas em um quadro compacto de {{regra:universo-min}} a {{regra:universo-max}}. O jogador assinala de {{fato:LF-01.min}} a {{fato:LF-01.max}} marcações no volante, pagando {{regra:preco}} pela aposta unitária de {{fato:LF-02.dezenas}} números, conforme valor verificado em {{regra:preco-desde}}.',
              fatos: ['LF-01', 'LF-02'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Em cada extração, saem do globo {{regra:sorteadas}} bolas, premiando bilhetes que alcancem {{fato:LF-03.faixas}} pontos. As três faixas inferiores pagam valores fixos definidos previamente, enquanto as duas superiores dividem o saldo remanescente entre os ganhadores, acumulando apenas na faixa máxima quando não há vencedor.',
              fatos: ['LF-03', 'LF-06', 'LF-07', 'LF-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Os concursos de final zero e o sorteio comemorativo anual de {{fato:LF-10.mes}} ampliam a concentração na faixa principal. Pelo menu desta página você navega entre edições anteriores, regras de cálculo e conferência privativa.',
              fatos: ['LF-07', 'LF-10'],
              escopo: 'caixa',
            },
            {
              tipo: 'paragrafo',
              texto:
                'Consulte nos atalhos da seção a explicação sobre desdobramentos, o calendário dinâmico alimentado pelos dados reais coletados e o conferidor sem transmissão externa de palpites.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    concurso: {
      titulo: 'Leitura do resultado deste concurso da Lotofácil',
      descricao:
        'Veja como interpretar ganhadores fixos e rateio de quatorze e quinze pontos neste concurso da Lotofácil.',
      secoes: [
        {
          titulo: 'Faixas fixas, rateio variável e acumulação',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Nesta edição foram extraídas {{regra:sorteadas}} dezenas dentro do universo de {{fato:LF-01.universo}} possibilidades. A tabela oficial apresenta cinco patamares premiáveis — {{fato:LF-03.faixas}} acertos — combinando pagamentos predefinidos nas faixas iniciais com divisão proporcional no topo.',
              fatos: ['LF-01', 'LF-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Os acertos de onze, doze e treze pontos pagam respectivamente {{fato:LF-06.onze}}, {{fato:LF-06.doze}} e {{fato:LF-06.treze}} por aposta simples contemplada. Deduzidos esses montantes, os acertadores de quatorze pontos recebem {{fato:LF-07.quatorze}} do restante, e quem crava quinze dezenas divide {{fato:LF-07.quinze}} nos concursos habituais, podendo chegar a {{fato:LF-07.quinzeFinal0}} nos de final zero; se ninguém atingir o topo, o prêmio acumula na faixa principal.',
              fatos: ['LF-06', 'LF-07', 'LF-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'O prazo legal estipulado pela CAIXA para resgatar valores premiados encerra {{fato:LF-09.prazo}} depois da realização do sorteio. Para validar suas marcações localmente sem expor nenhum bilhete na rede, siga diretamente para o conferidor deste portal.',
              fatos: ['LF-09'],
            },
          ],
        },
      ],
    },

    'como-jogar': {
      titulo: 'Como jogar na Lotofácil',
      descricao:
        'Preenchimento do cartão de vinte e cinco números, apostas combinadas até vinte dezenas, Teimosinha e Bolão oficial.',
      secoes: [
        {
          titulo: 'Estrutura da cartela e escolha dos números',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A mecânica da Lotofácil destaca-se pela proporção elevada entre números sorteados e total disponível no cartão. Entre os números de {{regra:universo-min}} a {{regra:universo-max}}, o sistema sorteia exatamente {{regra:sorteadas}} bolas por concurso, deixando apenas dez dezenas fora da urna em cada extração.',
              fatos: ['LF-01'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Para preencher um jogo simples, basta selecionar {{fato:LF-02.dezenas}} dezenas ao custo unitário de {{regra:preco}}, quantia verificada na fonte oficial em {{regra:preco-desde}}. Caso queira ampliar a cobertura numérica em um único bilhete, o volante permite elevar a marcação até {{fato:LF-01.max}} dezenas, multiplicando proporcionalmente a quantidade de combinações geradas.',
              fatos: ['LF-01', 'LF-02'],
            },
          ],
        },
        {
          titulo: 'Roteiro prático de preenchimento e registro',
          blocos: [
            {
              tipo: 'lista',
              itens: [
                'Escolha entre {{fato:LF-01.min}} e {{fato:LF-01.max}} dezenas dentro da grade numerada até {{fato:LF-01.universo}}, avaliando o orçamento disponível para jogos múltiplos.',
                'Verifique que cada dezena extra além da aposta básica de {{fato:LF-02.dezenas}} números aumenta rapidamente o total de combinações cobradas a {{fato:LF-02.preco}} cada.',
                'Se desejar repetir os mesmos números sem preencher novos volantes semanalmente, ative a Teimosinha por {{fato:LF-04.opcoes}} concursos seguidos.',
                'Considere ingressar em um Bolão oficial quando buscar apostas com mais dezenas divididas em cotas a partir de {{fato:LF-05.cota}}.',
              ],
              fatos: ['LF-01', 'LF-02', 'LF-04', 'LF-05'],
            },
          ],
        },
        {
          titulo: 'Apostas múltiplas de quinze a vinte dezenas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Embora a variação entre {{regra:dezenas-min}} e {{regra:dezenas-max}} dezenas pareça pequena à primeira vista, a quantidade de subconjuntos de {{regra:sorteadas}} números cresce em ritmo acelerado. Confira na tabela dinâmica a seguir o total de apostas equivalentes e o valor consolidado com base no preço unitário oficial de {{fato:LF-02.preco}}.',
              fatos: ['LF-02'],
            },
            { tipo: 'tabela-apostas' },
          ],
        },
        {
          titulo: 'Teimosinha e regras do Bolão CAIXA',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Na modalidade Teimosinha, a Lotofácil oferece um dos maiores leques de continuidade entre as loterias federais: o apostador escolhe manter exatamente o mesmo jogo ativo por {{fato:LF-04.opcoes}} extrações sucessivas. Essa opção facilita o acompanhamento de combinações pessoais ao longo de semanas sem exigir novo preenchimento manual de volante a cada concurso.',
              fatos: ['LF-04'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Já para apostas coletivas via Bolão oficial, o valor mínimo exigido pela CAIXA é de {{fato:LF-05.minimo}}, com cota individual mínima de {{fato:LF-05.cota}} e eventual tarifa de serviço adicional de até {{fato:LF-05.tarifa}} quando comercializado em casas lotéricas. Como os bilhetes múltiplos com dezesseis até {{fato:LF-01.max}} dezenas possuem custo elevado para um único participante, o bolão costuma ser o caminho adotado por grupos para ratear o valor da cartela e assegurar comprovantes individuais para cada integrante.',
              fatos: ['LF-01', 'LF-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Nosso site não comercializa volantes, não aceita pagamentos e atua apenas como guia informativo e ferramenta gratuita de conferência no navegador. Ao montar apostas múltiplas, você pode testar os resultados no conferidor da Lotofácil antes de descartar qualquer comprovante.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'como-conferir': {
      titulo: 'Como conferir apostas da Lotofácil',
      descricao:
        'Dicas práticas para conferir cartões densos de quinze a vinte dezenas, desdobramentos múltiplos e privacidade local.',
      secoes: [
        {
          titulo: 'Conferência rápida por exclusão e faixas premiadas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Como a aposta básica da Lotofácil marca {{fato:LF-02.dezenas}} números dentre {{fato:LF-01.universo}}, uma técnica prática na conferência manual é localizar primeiro os números que ficaram fora do seu recibo. Em um jogo simples, restam apenas dez dezenas não marcadas; contar quantas dessas dez apareceram no sorteio revela imediatamente quantos acertos você obteve dentre as faixas de {{fato:LF-03.faixas}} pontos, tornando a checagem muito mais ágil e menos sujeita a erros de leitura.',
              fatos: ['LF-01', 'LF-02', 'LF-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Tenha atenção redobrada ao número do concurso no cabeçalho do comprovante caso tenha optado pela Teimosinha de {{fato:LF-04.opcoes}} edições, pois o mesmo papel cobre toda a série contratada e pode premiar em qualquer extração dentro da vigência. Guarde o bilhete protegido da umidade e do calor excessivo enquanto houver sorteios pendentes.',
              fatos: ['LF-04'],
            },
          ],
        },
        {
          titulo: 'Contagem analítica em volantes múltiplos',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Quem registra um volante múltiplo com dezesseis até {{fato:LF-01.max}} dezenas concorre simultaneamente com dezenas, centenas ou milhares de combinações simples internas. Quando o jogo acerta doze, treze, quatorze ou quinze bolas, o bilhete acumula múltiplos prêmios simultâneos nas faixas fixas de {{fato:LF-06.treze}}, {{fato:LF-06.doze}} e {{fato:LF-06.onze}}, além dos eventuais prêmios das faixas principais de rateio percentual.',
              fatos: ['LF-01', 'LF-06'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Por exemplo, uma aposta múltipla de dezesseis números que acerta quatorze bolas entre as sorteadas recebe não apenas prêmios da segunda faixa, mas também dezenas combinadas premiadas nos treze acertos, somando valores fixos relevantes no total do recibo. O motor do nosso conferidor aplica cálculo combinatório exato sobre o conjunto marcado, listando cada faixa contemplada sem exigir que você expanda bilhete por bilhete manualmente. Veja abaixo um exemplo real de conferência verificado com dados oficiais.',
              fatos: ['LF-03', 'LF-06'],
            },
            { tipo: 'exemplo-conferencia' },
          ],
        },
        {
          titulo: 'Execução local e validade jurídica do comprovante',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Toda a conferência ocorre exclusivamente dentro da página carregada no seu navegador. Suas dezenas não trafegam pela internet após o carregamento do concurso, não ficam em banco de dados e tampouco geram registros em cookies ou armazenamento persistente, preservando total controle sobre os palpites digitados.',
              escopo: 'portal',
            },
            {
              tipo: 'paragrafo',
              texto:
                'Apesar da precisão do cálculo local para apostas simples de {{fato:LF-02.dezenas}} números ou cartões múltiplos, apenas o recibo impresso emitido por canal autorizado ou o registro oficial da CAIXA habilita o saque do prêmio, que deve ocorrer em até {{fato:LF-09.prazo}} a partir do sorteio, garantindo segurança jurídica ao titular do bilhete premiado.',
              fatos: ['LF-02', 'LF-09'],
            },
          ],
        },
      ],
    },

    'regras-e-premiacao': {
      titulo: 'Regras, prêmios fixos e rateio da Lotofácil',
      descricao:
        'Valores fixos de onze a treze acertos, percentuais de quatorze e quinze pontos, concursos de final zero e Independência.',
      secoes: [
        {
          titulo: 'Prêmios fixos e distribuição do saldo variável',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A estrutura de premiação da Lotofácil divide-se em dois momentos bem definidos. Primeiro, a CAIXA apura todos os bilhetes premiados nas três faixas inferiores — onze, doze e treze pontos — e paga valores fixos unitários para cada combinação ganhadora, independentemente da quantidade total de acertadores naquela edição. Somente depois de deduzir esses pagamentos fixos do bolo de premiação é que os percentuais são aplicados sobre o saldo restante para formar os prêmios das duas faixas superiores.',
              fatos: ['LF-03', 'LF-06', 'LF-07'],
            },
            { tipo: 'tabela-faixas' },
            {
              tipo: 'lista',
              itens: [
                'Treze acertos: prêmio fixo de {{fato:LF-06.treze}} por combinação vencedora, multiplicado conforme a quantidade de acertos em jogos múltiplos.',
                'Doze acertos: prêmio fixo de {{fato:LF-06.doze}} por combinação vencedora, pago integralmente mesmo quando há muitos ganhadores.',
                'Onze acertos: prêmio fixo de {{fato:LF-06.onze}} para cada aposta simples premiada dentro da menor faixa de pagamento.',
                'Quatorze acertos: recebe {{fato:LF-07.quatorze}} da parcela restante destinada às faixas principais, divididos igualmente entre todos os acertadores.',
                'Quinze acertos em concursos regulares: recebe {{fato:LF-07.quinze}} do restante, enquanto {{fato:LF-07.final0}} acumulam para finais zero e {{fato:LF-07.especial}} alimentam o sorteio especial de {{fato:LF-10.mes}}.',
                'Quinze acertos nos concursos de final zero: a parcela sobe para {{fato:LF-07.quinzeFinal0}}, mantendo {{fato:LF-07.quatorze}} na segunda faixa e {{fato:LF-07.especial}} na reserva de {{fato:LF-10.mes}}.',
              ],
              fatos: ['LF-06', 'LF-07', 'LF-10'],
            },
          ],
        },
        {
          titulo: 'Regra de acumulação e Sorteio Especial da Independência',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Quando nenhuma aposta registrada atinge os quinze acertos em um concurso regular, o valor da faixa principal acumula automaticamente para a edição seguinte na mesma categoria de quinze acertos. Por outro lado, como as faixas de onze, doze e treze pontos contam com prêmios fixos de {{fato:LF-06.onze}}, {{fato:LF-06.doze}} e {{fato:LF-06.treze}}, essas categorias garantem retorno predefinido por combinação simples ganhadora — e nos jogos múltiplos de até {{fato:LF-01.max}} dezenas cada combinação equivalente premiada recebe integralmente o seu valor unitário correspondente.',
              fatos: ['LF-01', 'LF-06', 'LF-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Anualmente, durante o mês de {{fato:LF-10.mes}}, realiza-se o Sorteio Especial da Independência, financiado em parte pela reserva de {{fato:LF-07.especial}} retida em cada concurso ordinário para impulsionar a premiação principal da edição comemorativa. Todos os prêmios regulares e especiais prescrevem em {{fato:LF-09.prazo}} contados da data oficial da extração, exigindo atenção do titular ao calendário de resgate nas agências bancárias ou casas lotéricas autorizadas pela CAIXA.',
              fatos: ['LF-07', 'LF-09', 'LF-10'],
            },
          ],
        },
        {
          titulo: 'Transparência nos valores publicados no portal',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Este site exibe estritamente os valores apurados e divulgados pela operadora oficial para cada faixa de premiação em cada concurso encerrado, sem projeções próprias nem garantia de rentabilidade. Ao consultar o histórico ou o conferidor, lembre-se de que apostas simples custam {{fato:LF-02.preco}} para {{fato:LF-02.dezenas}} números dentre os {{fato:LF-01.universo}} disponíveis no volante e cada bilhete deve ser validado oficialmente antes do recebimento na rede credenciada.',
              fatos: ['LF-01', 'LF-02'],
            },
          ],
        },
      ],
    },

    'calendario-de-sorteios': {
      titulo: 'Calendário de sorteios da Lotofácil e concursos especiais',
      descricao:
        'Acompanhe o próximo concurso previsto no histórico real, concursos de final zero e a edição especial de setembro.',
      secoes: [
        {
          titulo: 'Próxima extração prevista e histórico efetivo',
          blocos: [
            { tipo: 'proximo-concurso' },
            {
              tipo: 'paragrafo',
              texto:
                'Os dados acima refletem exatamente o próximo concurso previsto e as datas reais dos últimos sorteios armazenados no portal. Para evitar informações desatualizadas em feriados nacionais ou ajustes operacionais da CAIXA, esta página não exibe tabela fixa de dias da semana nem horários rígidos de extração, privilegiando sempre o registro factual apurado a cada atualização oficial.',
              escopo: 'portal',
            },
          ],
        },
        {
          titulo: 'Ciclo de concursos de final zero',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A cada dezena completa na numeração dos concursos — quando o número do sorteio termina em zero — ocorre redistribuição especial no rateio do saldo restante: a fatia da faixa de quinze acertos salta de {{fato:LF-07.quinze}} para {{fato:LF-07.quinzeFinal0}}, somando os {{fato:LF-07.final0}} retidos ao longo dos nove concursos regulares anteriores para impulsionar a faixa principal e atrair maior atenção do público para essas edições periódicas.',
              fatos: ['LF-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Mesmo nas edições de final zero, os prêmios fixos de {{fato:LF-06.onze}}, {{fato:LF-06.doze}} e {{fato:LF-06.treze}}, bem como os {{fato:LF-07.quatorze}} da faixa de quatorze acertos e o preço base de {{fato:LF-02.preco}} para marcar {{fato:LF-02.dezenas}} números no volante completo de {{fato:LF-01.universo}} dezenas, permanecem exatamente os mesmos de qualquer edição comum.',
              fatos: ['LF-01', 'LF-02', 'LF-06', 'LF-07'],
            },
          ],
        },
        {
          titulo: 'Lotofácil da Independência e acompanhamento contínuo',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Uma vez por ano, em {{fato:LF-10.mes}}, acontece o Sorteio Especial da Independência, cuja premiação principal recebe continuamente {{fato:LF-07.especial}} do saldo restante de cada concurso regular realizado ao longo do ciclo anual. Quem acompanha sequências longas pode recorrer à Teimosinha por {{fato:LF-04.opcoes}} edições seguidas sem precisar preencher novos volantes, lembrando sempre que eventuais prêmios acumulados ou regulares devem ser retirados dentro de {{fato:LF-09.prazo}} após o sorteio, e que em edições sem vencedor de quinze pontos o prêmio acumula na própria faixa principal.',
              fatos: ['LF-04', 'LF-07', 'LF-08', 'LF-09', 'LF-10'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'O indicador de status no topo do portal informa em tempo real de renderização se os resultados da edição mais recente já foram consolidados ou se o sorteio ainda está em apuração oficial, permitindo acompanhar todo o histórico com transparência e verificar datas passadas sempre que precisar conferir algum comprovante físico guardado.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'perguntas-frequentes': {
      titulo: 'Perguntas frequentes sobre a Lotofácil',
      descricao:
        'Dúvidas comuns sobre marcar vinte dezenas, valores fixos, concursos de final zero, Teimosinha, Bolão e conferência privativa.',
      perguntas: [
        {
          pergunta:
            'Marcar vinte dezenas na Lotofácil garante ao menos onze acertos em qualquer sorteio?',
          resposta:
            'Não. Como o volante reúne {{fato:LF-01.universo}} dezenas e são sorteadas quinze, ao marcar o máximo permitido de {{fato:LF-01.max}} números restam cinco dezenas sem marcação. Na hipótese extrema em que todas essas cinco dezenas não marcadas sejam sorteadas, o bilhete soma dez acertos — abaixo da menor faixa premiada, que começa em onze pontos dentre as categorias de {{fato:LF-03.faixas}} acertos.',
          fatos: ['LF-01', 'LF-03'],
          comum: false,
        },
        {
          pergunta:
            'Por que onze, doze e treze acertos têm valores fixos enquanto quatorze e quinze variam?',
          resposta:
            'Pela regra da CAIXA, os prêmios de {{fato:LF-06.onze}} para onze acertos, {{fato:LF-06.doze}} para doze e {{fato:LF-06.treze}} para treze são descontados primeiro do montante total de premiação. Somente o valor que sobra depois desses pagamentos é rateado percentualmente entre os acertadores de quatorze ({{fato:LF-07.quatorze}}) e quinze pontos ({{fato:LF-07.quinze}}).',
          fatos: ['LF-06', 'LF-07'],
          comum: false,
        },
        {
          pergunta: 'O que muda nos concursos de final zero da Lotofácil?',
          resposta:
            'Nos concursos terminados em zero, a parcela destinada aos acertadores de quinze pontos sobe para {{fato:LF-07.quinzeFinal0}} do saldo remanescente, incorporando a reserva de {{fato:LF-07.final0}} acumulada a cada concurso regular. As faixas de quatorze pontos ({{fato:LF-07.quatorze}}) e a reserva de {{fato:LF-07.especial}} para {{fato:LF-10.mes}} mantêm os mesmos percentuais.',
          fatos: ['LF-07', 'LF-10'],
          comum: false,
        },
        {
          pergunta: 'Quando ocorre o Sorteio Especial da Independência e como ele é financiado?',
          resposta:
            'O Sorteio Especial da Independência é realizado anualmente em {{fato:LF-10.mes}}. Ao longo de todos os concursos anteriores, {{fato:LF-07.especial}} do saldo restante de premiação ficam reservados continuamente para compor a faixa principal dessa edição comemorativa, mantendo o preço base de {{fato:LF-02.preco}} na aposta de {{fato:LF-02.dezenas}} números.',
          fatos: ['LF-02', 'LF-07', 'LF-10'],
          comum: false,
        },
        {
          pergunta: 'Quais são as opções de Teimosinha e os limites mínimos do Bolão na Lotofácil?',
          resposta:
            'Na Teimosinha é possível repetir exatamente a mesma aposta em {{fato:LF-04.opcoes}} concursos consecutivos. Para Bolão CAIXA, o preço mínimo global é de {{fato:LF-05.minimo}}, com cota mínima de {{fato:LF-05.cota}} e eventual tarifa de serviço adicional de até {{fato:LF-05.tarifa}} cobrada pelas unidades lotéricas.',
          fatos: ['LF-04', 'LF-05'],
          comum: false,
        },
        {
          pergunta:
            'O que acontece quando ninguém acerta quinze dezenas e qual o prazo de resgate?',
          resposta:
            'Se nenhuma aposta atingir os quinze acertos, o prêmio dessa faixa específica acumula para a extração seguinte na mesma faixa máxima. Todos os ganhadores de qualquer faixa têm até {{fato:LF-09.prazo}} após a data do sorteio para retirar o valor devido.',
          fatos: ['LF-08', 'LF-09'],
          comum: false,
        },
        {
          pergunta: 'Posso conferir vários jogos da Lotofácil sem criar conta nem enviar dados?',
          resposta:
            'Sim. O conferidor funciona integralmente na memória do seu navegador, sem login e sem envio das dezenas escolhidas a servidores, cookies ou ferramentas externas.',
          comum: true,
          escopo: 'portal',
        },
        {
          pergunta: 'O resultado mostrado na ferramenta garante o pagamento na casa lotérica?',
          resposta:
            'A ferramenta fornece uma leitura informativa baseada nos números divulgados pela CAIXA, mas o único documento hábil para pagamento de prêmios é o comprovante oficial impresso ou registrado diretamente nos canais autorizados da loteria.',
          comum: true,
          escopo: 'portal',
        },
      ],
    },
  },
};
