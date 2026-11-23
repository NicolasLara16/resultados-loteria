/**
 * Conteúdo editorial factual da Mega-Sena (Etapa 4B; docs/19 §2, docs/18 §8.1/§8.3).
 *
 * - Todos os números e valores vêm de `facts.ts` (V1, docs/07 §15.2) ou `rules.ts`.
 * - Fatos bloqueados (MS-12 data da Mega da Virada, MS-13 dias/horários) ficam de fora.
 * - `published` não é declarado aqui: é derivado por `evaluatePublication`.
 */

import type { EditorialInput } from '../core/editorial';

export const megaSenaEditorial: EditorialInput = {
  lottery: 'megasena',
  paginas: {
    hub: {
      titulo: 'Resultados da Mega-Sena e visão geral das regras',
      descricao:
        'Confira o último sorteio da Mega-Sena, faixas de Sena, Quina e Quadra, preço da aposta simples e atalhos para o conferidor.',
      secoes: [
        {
          titulo: 'Como a Mega-Sena funciona em resumo',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Na Mega-Sena, o apostador escolhe entre {{regra:dezenas-min}} e {{regra:dezenas-max}} dezenas no volante que reúne os números de {{regra:universo-min}} a {{regra:universo-max}}. A aposta simples, com {{fato:MS-02.dezenas}} dezenas marcadas, tem valor oficial de {{regra:preco}}, conforme verificação realizada em {{regra:preco-desde}} na página da CAIXA.',
              fatos: ['MS-01', 'MS-02'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Em cada concurso regular são sorteadas {{regra:sorteadas}} dezenas e premiam-se os bilhetes que atingem {{fato:MS-03.faixas}} acertos, correspondentes respectivamente à Sena, à Quina e à Quadra. Quando nenhuma aposta acerta determinada faixa, o valor correspondente acumula para o concurso seguinte na mesma categoria.',
              fatos: ['MS-03', 'MS-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Parcelas específicas do prêmio bruto também formam reservas para os concursos com final zero ou cinco e para a Sena do último concurso especial da modalidade, além das regras próprias da Mega da Virada (vendas em {{fato:MS-10.vendas}}). Este painel centraliza o último resultado oficial apurado, o histórico completo e o acesso direto ao conferidor no navegador.',
              fatos: ['MS-07', 'MS-10'],
            },
          ],
        },
        {
          titulo: 'Navegação desta modalidade no portal',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Use os guias dedicados abaixo para consultar a tabela de apostas múltiplas, entender o rateio detalhado por faixa, acompanhar o próximo concurso previsto e conferir jogos no navegador sem envio de dezenas a servidores externos.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    concurso: {
      titulo: 'Guia de leitura deste concurso da Mega-Sena',
      descricao:
        'Entenda o resultado, o rateio entre Sena, Quina e Quadra e as regras de acumulação e resgate de prêmios da Mega-Sena.',
      secoes: [
        {
          titulo: 'Interpretação do resultado e das faixas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Os números exibidos acima representam as {{regra:sorteadas}} dezenas oficiais apuradas dentre o universo de {{fato:MS-01.universo}} opções do volante. Recebem premiação nesta edição os jogos que alcançarem {{fato:MS-03.faixas}} acertos, com divisão igualitária do montante entre todos os bilhetes vencedores dentro de cada faixa.',
              fatos: ['MS-01', 'MS-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Caso o quadro de rateio aponte zero ganhadores na Sena, na Quina ou na Quadra, o respectivo saldo segue para a mesma faixa na edição subsequente, exceto nas edições especiais com regra própria de distribuição. Para a aposta simples de {{fato:MS-02.dezenas}} números, o preço base confirmado pela CAIXA é de {{fato:MS-02.preco}}.',
              fatos: ['MS-02', 'MS-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Os prêmios prescrevem após {{fato:MS-09.prazo}} da data do sorteio; valores não resgatados dentro desse limite são repassados ao FIES. Confira sempre o comprovante físico impresso antes de descartar qualquer recibo.',
              fatos: ['MS-09'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Ao seguir para a ferramenta de conferência a partir desta página, o cálculo roda apenas na memória do seu navegador, sem vínculo com a CAIXA nem intermediação de apostas.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'como-jogar': {
      titulo: 'Como jogar na Mega-Sena',
      descricao:
        'Passo a passo do volante de sessenta dezenas, apostas múltiplas, Surpresinha, Teimosinha e regras oficiais do Bolão CAIXA.',
      secoes: [
        {
          titulo: 'Escolha de dezenas no volante e preço base',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'O cartão da Mega-Sena apresenta os números inteiros de {{regra:universo-min}} até {{regra:universo-max}}. Para registrar uma aposta válida, é necessário assinalar no mínimo {{fato:MS-01.min}} e no máximo {{fato:MS-01.max}} dezenas por jogo. Quanto maior a quantidade selecionada além do mínimo, maior o número de combinações equivalentes e o preço total do bilhete.',
              fatos: ['MS-01'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'A aposta simples contempla {{fato:MS-02.dezenas}} dezenas e custa {{regra:preco}}, valor oficial verificado pela equipe em {{regra:preco-desde}}. Esse valor unitário serve de multiplicador direto para todas as apostas múltiplas: cada combinação adicional de {{regra:sorteadas}} números dentro do conjunto escolhido acrescenta o custo de uma aposta simples ao recibo.',
              fatos: ['MS-02'],
            },
          ],
        },
        {
          titulo: 'Passo a passo para montar sua aposta',
          blocos: [
            {
              tipo: 'lista',
              itens: [
                'Defina quantas dezenas deseja marcar no volante, respeitando o intervalo oficial entre {{fato:MS-01.min}} e {{fato:MS-01.max}} números disponíveis no cartão.',
                'Se preferir não escolher manualmente, ative a Surpresinha para que o sistema selecione as dezenas aleatoriamente em seu lugar.',
                'Avalie repetir a mesma combinação em edições seguidas por meio da Teimosinha, disponível para {{fato:MS-04.opcoes}} concursos consecutivos.',
                'Antes de confirmar o registro no atendimento lotérico ou canal oficial, verifique no visor o preço correspondente à quantidade exata de dezenas assinaladas.',
              ],
              fatos: ['MS-01', 'MS-04', 'MS-05'],
            },
          ],
        },
        {
          titulo: 'Tabela oficial de apostas múltiplas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Marcar acima de {{fato:MS-02.dezenas}} números aumenta exponencialmente o total de combinações de {{regra:sorteadas}} dezenas incluídas em um único volante. A tabela calculada abaixo mostra exatamente quantos jogos simples equivalem a cada quantidade escolhida e o respectivo valor total multiplicado por {{fato:MS-02.preco}}.',
              fatos: ['MS-02'],
            },
            { tipo: 'tabela-apostas' },
          ],
        },
        {
          titulo: 'Teimosinha, Surpresinha e Bolão CAIXA',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Além da aposta avulsa, a CAIXA oferece a Surpresinha, em que o sistema define o palpite aleatoriamente sem intervenção manual, e a Teimosinha, que mantém exatamente os mesmos números ativos por {{fato:MS-04.opcoes}} concursos seguidos. Essa continuidade evita ter de preencher um novo volante a cada edição quando o apostador prefere insistir em uma sequência fixa.',
              fatos: ['MS-04', 'MS-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Quem prefere dividir o custo de volantes maiores em grupo pode participar do Bolão CAIXA. Na Mega-Sena, o bolão exige valor mínimo de {{fato:MS-06.minimo}}, com cota mínima a partir de {{fato:MS-06.cota}}. Cada bolão aceita entre {{fato:MS-06.cotasMin}} e {{fato:MS-06.cotasMax}} cotas e comporta até {{fato:MS-06.apostasMax}} apostas por recibo; nas unidades lotéricas pode incidir tarifa de serviço adicional de até {{fato:MS-06.tarifa}}, cabendo a cada participante guardar o seu próprio comprovante individual de cota.',
              fatos: ['MS-06'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Este portal tem caráter exclusivamente informativo e não realiza venda de apostas, cotas de bolão ou intermediação financeira. Para testar combinações gratuitamente antes ou depois de apostar, acesse o conferidor da Mega-Sena e verifique quantas apostas equivalentes seu volante contempla com base no preço oficial.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'como-conferir': {
      titulo: 'Como conferir apostas da Mega-Sena',
      descricao:
        'Saiba ler seu comprovante, conferir apostas múltiplas sem erro e usar nosso conferidor local com privacidade total no navegador.',
      secoes: [
        {
          titulo: 'Leitura correta do recibo e acertos válidos',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Para conferir um bilhete da Mega-Sena, compare cada dezena impressa no seu recibo com as {{regra:sorteadas}} dezenas sorteadas no concurso correspondente, lembrando que a ordem crescente ou de extração no globo não altera o resultado. Qualquer bilhete que reúna {{fato:MS-03.faixas}} acertos dentre os números sorteados faz jus a premiação na respectiva faixa.',
              fatos: ['MS-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Observe também a numeração exata do concurso no cabeçalho do recibo antes de descartá-lo. Quando a aposta tiver sido registrada pela Teimosinha para {{fato:MS-04.opcoes}} extrações consecutivas, o mesmo papel térmico permanece válido por toda a série contratada e deve ser protegido do calor, da umidade e da exposição direta ao sol até o fim dos sorteios.',
              fatos: ['MS-04'],
            },
          ],
        },
        {
          titulo: 'Como funcionam apostas múltiplas na conferência',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Quando você marca mais de {{fato:MS-02.dezenas}} dezenas — podendo chegar até {{fato:MS-01.max}} no volante — o sistema não avalia apenas a maior faixa atingida isoladamente. Em vez disso, contabiliza todas as combinações distintas de {{regra:sorteadas}} números formadas pelas dezenas marcadas que alcançam Sena, Quina ou Quadra, pagando o somatório integral de todas as faixas contempladas.',
              fatos: ['MS-01', 'MS-02', 'MS-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Por exemplo, se uma aposta de sete dezenas acerta exatamente todas as {{regra:sorteadas}} bolas sorteadas, além de faturar uma Sena, o mesmo bilhete também garante seis prêmios de Quina porque a sétima dezena forma seis combinações adicionais de cinco acertos junto com cinco das bolas corretas. O mesmo princípio vale se o bilhete marcar oito ou mais dezenas e acertar quatro ou cinco bolas: múltiplas Quadras e Quinas se somam no recibo, e o cálculo analítico do portal aponta todas essas quantidades instantaneamente sem precisar expandir jogos um a um.',
              fatos: ['MS-01', 'MS-03'],
            },
            { tipo: 'exemplo-conferencia' },
          ],
        },
        {
          titulo: 'Privacidade no navegador e validade do bilhete',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'No conferidor deste portal, todos os números digitados ou marcados no volante permanecem exclusivamente na memória da aba aberta. Nenhuma dezena é enviada ao servidor, gravada em cookies, salva em armazenamento local ou compartilhada com serviços externos, garantindo sigilo durante toda a checagem de seus bilhetes.',
              escopo: 'portal',
            },
            {
              tipo: 'paragrafo',
              texto:
                'O resumo exibido na tela tem finalidade meramente informativa e não substitui a validação oficial nos canais da CAIXA. Apenas o bilhete físico original ou o comprovante eletrônico oficial garante direito ao pagamento dentro do prazo legal de {{fato:MS-09.prazo}} após o sorteio, motivo pelo qual convém conferir os números impressos logo após o registro.',
              fatos: ['MS-09'],
            },
          ],
        },
      ],
    },

    'regras-e-premiacao': {
      titulo: 'Regras e faixas de premiação da Mega-Sena',
      descricao:
        'Distribuição do prêmio bruto, percentuais de Sena, Quina e Quadra, reserva de final zero ou cinco, Mega da Virada e prescrição.',
      secoes: [
        {
          titulo: 'Faixas de acerto e divisão do prêmio bruto',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Na Mega-Sena, o prêmio bruto corresponde a {{fato:MS-07.bruto}} da arrecadação total de cada concurso. Sobre esse montante líquido destinado à premiação, a CAIXA aplica uma divisão percentual fixa entre as três faixas principais e separa reservas específicas para os concursos de final zero ou cinco e para a Sena do último concurso especial da modalidade.',
              fatos: ['MS-07'],
            },
            { tipo: 'tabela-faixas' },
            {
              tipo: 'lista',
              itens: [
                'Sena ({{fato:MS-03.faixas}} — maior faixa): recebe {{fato:MS-07.sena}} do prêmio bruto nos concursos regulares, divididos em partes iguais entre os bilhetes de seis acertos.',
                'Quina (cinco acertos): fica com {{fato:MS-07.quina}} da quantia reservada à premiação para rateio proporcional entre os ganhadores.',
                'Quadra (quatro acertos): distribui {{fato:MS-07.quadra}} entre todas as combinações que acertarem quatro dezenas.',
                'Reserva para finais zero ou cinco: {{fato:MS-07.final05}} acumulam continuamente para reforçar a primeira faixa nesses concursos específicos.',
                'Reserva especial: {{fato:MS-07.especial}} ficam reservados para compor a Sena do último concurso especial da modalidade.',
              ],
              fatos: ['MS-03', 'MS-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Quando há mais de uma aposta vencedora dentro da mesma faixa de premiação, o montante reservado àquela faixa é rateado igualmente pelo número total de combinações simples premiadas, considerando também os jogos múltiplos de até {{fato:MS-01.max}} dezenas que tenham gerado mais de uma combinação ganhadora ao custo base de {{fato:MS-02.preco}} por combinação simples.',
              fatos: ['MS-01', 'MS-02', 'MS-03'],
            },
          ],
        },
        {
          titulo: 'Acumulação, Mega da Virada e {{fato:MS-11.nome}}',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Nos sorteios regulares, sempre que não houver aposta vencedora em qualquer uma das faixas premiadas, o valor correspondente acumula integralmente para o concurso seguinte na respectiva faixa de premiação, somando-se ao rateio previsto para a extração posterior até que apareçam acertadores naquela categoria. Essa regra vale tanto para a Sena quanto para a Quina e a Quadra.',
              fatos: ['MS-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Na Mega da Virada, cujas vendas ocorrem durante os meses de {{fato:MS-10.vendas}}, a regra de rateio muda significativamente: {{fato:MS-10.sena}} vão para a primeira faixa, {{fato:MS-10.quina}} para a segunda e {{fato:MS-10.quadra}} para a terceira. Caso ninguém acerte os seis números, o prêmio principal é redistribuído entre os acertadores de cinco números da mesma edição, sem acumular para concursos seguintes. A CAIXA também registra o concurso comemorativo {{fato:MS-11.nome}}, com regras próprias divulgadas em seu regulamento oficial.',
              fatos: ['MS-10', 'MS-11'],
            },
          ],
        },
        {
          titulo: 'Prescrição dos prêmios e consulta oficial',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Todo prêmio da Mega-Sena prescreve após {{fato:MS-09.prazo}} contados da data oficial do sorteio. Passado esse período sem comparecimento do titular do bilhete premiado às agências ou canais autorizados, o valor é transferido ao Fundo de Financiamento Estudantil (FIES), conforme norma oficial da CAIXA.',
              fatos: ['MS-09'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Este portal espelha apenas os valores oficiais de rateio publicados após cada apuração e não calcula prêmios futuros por estimativa própria nem assegura resultados em apostas futuras, cabendo ao apostador validar o bilhete físico junto à rede credenciada.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'calendario-de-sorteios': {
      titulo: 'Calendário de sorteios e próximos concursos da Mega-Sena',
      descricao:
        'Acompanhe o próximo concurso previsto no histórico real e entenda concursos regulares, finais zero ou cinco e Mega da Virada.',
      secoes: [
        {
          titulo: 'Próximo concurso e histórico recente observado',
          blocos: [
            { tipo: 'proximo-concurso' },
            {
              tipo: 'paragrafo',
              texto:
                'O painel acima exibe a data prevista do próximo concurso e os sorteios recentes registrados diretamente do histórico oficial coletado pelo portal. Como feriados nacionais e programações especiais podem alterar dias de extração no decorrer do calendário, não publicamos tabela fixa semanal e confiamos apenas nas datas efetivas de cada concurso apurado e divulgado.',
              escopo: 'portal',
            },
          ],
        },
        {
          titulo: 'Concursos regulares e edições com final zero ou cinco',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Nos concursos comuns da Mega-Sena, o prêmio da Sena recebe {{fato:MS-07.sena}} do montante destinado à premiação, além de eventuais acumulações anteriores quando não há acertador de seis dezenas. O preço da aposta mínima segue em {{fato:MS-02.preco}} para marcação de {{fato:MS-02.dezenas}} números no volante, com prêmios cobrindo {{fato:MS-03.faixas}} acertos.',
              fatos: ['MS-02', 'MS-03', 'MS-07', 'MS-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Já nos concursos cuja numeração termina em zero ou cinco, entra em ação a reserva acumulada de {{fato:MS-07.final05}} separada continuamente ao longo dos sorteios ordinários anteriores. Essa mecânica cria ciclos periódicos com prêmio inicial reforçado na faixa principal, mantendo inalterados os percentuais de {{fato:MS-07.quina}} para a Quina e {{fato:MS-07.quadra}} para a Quadra.',
              fatos: ['MS-07'],
            },
          ],
        },
        {
          titulo: 'Mega da Virada e concursos especiais da CAIXA',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A captação da Mega da Virada ocorre nos meses de {{fato:MS-10.vendas}}, com rateio específico entre Sena, Quina e Quadra. Já pela divisão do prêmio bruto regular, {{fato:MS-07.especial}} ficam reservados para compor a Sena do último concurso especial da modalidade. A CAIXA divulga com antecedência o número do concurso especial correspondente e também disponibiliza na página oficial as normas do concurso comemorativo {{fato:MS-11.nome}}. Quem acompanha vários sorteios em sequência pode optar pela Teimosinha de {{fato:MS-04.opcoes}} concursos e lembrar do prazo legal de {{fato:MS-09.prazo}} para resgate de prêmios contemplados.',
              fatos: ['MS-04', 'MS-07', 'MS-09', 'MS-10', 'MS-11'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Sempre que um concurso entra em janela de apuração, o selo de atualização no topo da página indica claramente se o resultado já está disponível ou se o portal ainda aguarda a divulgação oficial, mantendo transparência integral sobre o estado dos dados exibidos e permitindo navegar pelos resultados passados com segurança e precisão.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'perguntas-frequentes': {
      titulo: 'Perguntas frequentes sobre a Mega-Sena',
      descricao:
        'Respostas diretas sobre apostas múltiplas, Mega da Virada, Bolão CAIXA, Teimosinha, prazo de resgate e privacidade no conferidor.',
      perguntas: [
        {
          pergunta:
            'Acertar cinco números em uma aposta de sete dezenas garante mais de uma Quina?',
          resposta:
            'Sim. Uma aposta com sete dezenas marcadas equivale a sete combinações simples de {{fato:MS-02.dezenas}} números. Se cinco dessas dezenas coincidirem com o sorteio oficial, a combinação exata dos cinco acertos aparece combinada com cada uma das duas dezenas restantes que não saíram, gerando duas Quinas e cinco Quadras no mesmo bilhete premiado.',
          fatos: ['MS-02', 'MS-03'],
          comum: false,
        },
        {
          pergunta: 'O prêmio principal da Mega da Virada pode acumular se ninguém acertar a Sena?',
          resposta:
            'Não. Durante as vendas em {{fato:MS-10.vendas}}, a Mega da Virada segue rateio especial com {{fato:MS-10.sena}} na primeira faixa, {{fato:MS-10.quina}} na segunda e {{fato:MS-10.quadra}} na terceira. Se nenhuma aposta acertar as seis dezenas, o prêmio principal passa automaticamente para os acertadores de cinco números.',
          fatos: ['MS-10'],
          comum: false,
        },
        {
          pergunta: 'Para onde vai o saldo sem ganhador nos sorteios regulares da Mega-Sena?',
          resposta:
            'Nos concursos regulares, a ausência de ganhadores em qualquer das faixas de {{fato:MS-03.faixas}} acertos faz o respectivo valor acumular para o concurso seguinte na mesma categoria de premiação, somando-se às parcelas de {{fato:MS-07.sena}} na Sena, {{fato:MS-07.quina}} na Quina ou {{fato:MS-07.quadra}} na Quadra.',
          fatos: ['MS-03', 'MS-07', 'MS-08'],
          comum: false,
        },
        {
          pergunta: 'Quais são os valores mínimos e limites de cotas do Bolão da Mega-Sena?',
          resposta:
            'Pelas regras da CAIXA, o bolão da Mega-Sena tem valor mínimo de {{fato:MS-06.minimo}}, com cota mínima a partir de {{fato:MS-06.cota}}. Cada bolão comporta de {{fato:MS-06.cotasMin}} a {{fato:MS-06.cotasMax}} cotas e até {{fato:MS-06.apostasMax}} apostas por recibo, podendo haver tarifa adicional de até {{fato:MS-06.tarifa}} nas lotéricas.',
          fatos: ['MS-06'],
          comum: false,
        },
        {
          pergunta: 'Como funcionam a Surpresinha e a Teimosinha na Mega-Sena?',
          resposta:
            'Na Surpresinha, o sistema escolhe aleatoriamente entre {{fato:MS-01.min}} e {{fato:MS-01.max}} dezenas no lugar do apostador. Já na Teimosinha, você mantém exatamente o mesmo jogo válido por {{fato:MS-04.opcoes}} concursos consecutivos, sem precisar preencher outro volante a cada extração.',
          fatos: ['MS-01', 'MS-04', 'MS-05'],
          comum: false,
        },
        {
          pergunta: 'Qual é o prazo para retirar um prêmio da Mega-Sena?',
          resposta:
            'Os prêmios da Mega-Sena prescrevem {{fato:MS-09.prazo}} após a data oficial do sorteio. Após esse prazo sem resgate presencial ou nos canais autorizados pela CAIXA, os recursos não reclamados são destinados integralmente ao FIES.',
          fatos: ['MS-09'],
          comum: false,
        },
        {
          pergunta: 'O portal salva as dezenas que eu digito no conferidor da Mega-Sena?',
          resposta:
            'Não. Todas as dezenas marcadas ou digitadas na página de conferência permanecem somente na memória local do seu navegador durante a visita. Nenhuma aposta é gravada em servidor, banco de dados, cookie ou armazenamento persistente do dispositivo.',
          comum: true,
          escopo: 'portal',
        },
        {
          pergunta: 'Posso registrar uma aposta ou comprar bolão diretamente por este site?',
          resposta:
            'Não. Este é um portal independente voltado à consulta de resultados públicos e conferência local de bilhetes. Não vendemos apostas, não intermediamos pagamentos e não temos vínculo institucional com a CAIXA.',
          comum: true,
          escopo: 'portal',
        },
      ],
    },
  },
};
