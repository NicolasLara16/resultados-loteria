/**
 * Conteúdo editorial factual da Quina (Etapa 4B; docs/19 §2, docs/18 §8.1/§8.3).
 *
 * - Números exclusivamente via `facts.ts` (V1, docs/07 §15.4) ou `rules.ts`.
 * - Fato bloqueado (QN-10 dias/horários) omitido conforme X2/D64.
 * - `published` é derivado determinístico em `evaluatePublication`.
 */

import type { EditorialInput } from '../core/editorial';

export const quinaEditorial: EditorialInput = {
  lottery: 'quina',
  paginas: {
    hub: {
      titulo: 'Quina: último concurso apurado e síntese das normas',
      descricao:
        'Acompanhe o sorteio recente da Quina, premiações de Duque a Quina, aposta mínima e acesso direto ao conferidor privado.',
      secoes: [
        {
          titulo: 'Visão geral da mecânica da Quina',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Com um quadro amplo de {{regra:universo-min}} a {{regra:universo-max}}, a Quina convida o participante a escolher entre {{fato:QN-01.min}} e {{fato:QN-01.max}} prognósticos por cartão. A entrada básica custa {{regra:preco}} para {{fato:QN-02.dezenas}} números selecionados, conforme preço oficial verificado em {{regra:preco-desde}} na página da CAIXA.',
              fatos: ['QN-01', 'QN-02'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Em cada apuração são extraídas {{regra:sorteadas}} bolas, premiando bilhetes que acertam {{fato:QN-03.faixas}} dezenas — conhecidas popularmente como Quina, Quadra, Terno e Duque. Quando não há vencedores em alguma categoria, a cota respectiva segue acumulada na própria faixa para a extração seguinte.',
              fatos: ['QN-03', 'QN-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'O regulamento prevê ainda acréscimo periódico nos concursos com terminação cinco e na tradicional Quina de São João em junho. Nesta página você confere o rateio oficial recente e acessa guias completos e conferência local.',
              fatos: ['QN-06', 'QN-09'],
              escopo: 'caixa',
            },
            {
              tipo: 'paragrafo',
              texto:
                'Explore os links internos para simular apostas múltiplas na tabela combinatória, rever concursos passados ou conferir seus bilhetes sem qualquer envio de dados.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    concurso: {
      titulo: 'Entendendo o resultado deste concurso da Quina',
      descricao:
        'Detalhes sobre as faixas de Quina, Quadra, Terno e Duque, acumulação por categoria e prazo de retirada do prêmio.',
      secoes: [
        {
          titulo: 'Conferência das faixas e regra de acumulação',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'As {{regra:sorteadas}} dezenas divulgadas acima foram sorteadas dentro do conjunto de {{fato:QN-01.universo}} números possíveis. Qualquer combinação aposta com {{fato:QN-03.faixas}} coincidências figura entre as faixas pagantes desta extração.',
              fatos: ['QN-01', 'QN-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Caso nenhuma aposta atinja cinco, quatro, três ou dois acertos em concurso comum, o montante destinado à faixa sem ganhadores acumula diretamente na respectiva categoria para a edição subsequente, mantendo como referência base a aposta unitária de {{fato:QN-02.preco}}.',
              fatos: ['QN-02', 'QN-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Ganhadores contemplados em qualquer faixa dispõem de {{fato:QN-08.prazo}} após o sorteio para efetuar o saque em canal oficial da CAIXA. A checagem feita aqui serve como apoio informativo no navegador e preserva integralmente o sigilo dos números informados.',
              fatos: ['QN-08'],
            },
          ],
        },
      ],
    },

    'como-jogar': {
      titulo: 'Como jogar na Quina',
      descricao:
        'Guia do volante de oitenta números, marcação de cinco a quinze dezenas, Teimosinha e normas do Bolão da Quina.',
      secoes: [
        {
          titulo: 'Volante de oitenta opções e aposta simples',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'O cartão da Quina oferece numeração corrida entre {{regra:universo-min}} e {{regra:universo-max}}. Diferente de modalidades com sorteio extenso, aqui o globo libera apenas {{regra:sorteadas}} dezenas por extração, o que torna a escolha de cada número estratégica para cobrir esse universo amplo.',
              fatos: ['QN-01'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'O jogo padrão exige a marcação de {{fato:QN-02.dezenas}} números ao preço de {{regra:preco}}, valor verificado na página da CAIXA em {{regra:preco-desde}}. É permitido ampliar o palpite até {{fato:QN-01.max}} dezenas no mesmo volante, convertendo o bilhete em uma aposta combinada cujo custo acompanha exatamente a quantidade de quinas simples formadas.',
              fatos: ['QN-01', 'QN-02'],
            },
          ],
        },
        {
          titulo: 'Etapas para registrar seu palpite',
          blocos: [
            {
              tipo: 'lista',
              itens: [
                'Selecione de {{fato:QN-01.min}} a {{fato:QN-01.max}} dezenas no quadro que abrange até o número {{fato:QN-01.universo}}.',
                'Verifique o preço total antes de pagar, sabendo que a combinação mínima de {{fato:QN-02.dezenas}} números vale {{fato:QN-02.preco}}.',
                'Avalie utilizar a Teimosinha caso pretenda concorrer com a mesma sequência por {{fato:QN-04.opcoes}} sorteios consecutivos.',
                'Para jogar em grupo, considere o Bolão oficial com valor global mínimo de {{fato:QN-05.minimo}} e divisão de {{fato:QN-05.cotasMin}} até {{fato:QN-05.cotasMax}} participantes.',
              ],
              fatos: ['QN-01', 'QN-02', 'QN-04', 'QN-05'],
            },
          ],
        },
        {
          titulo: 'Escala de combinações em apostas múltiplas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Cada número adicional além das {{regra:dezenas-min}} dezenas iniciais amplia de forma combinatória a quantidade de jogos de {{regra:sorteadas}} bolas presentes no recibo. A tabela gerada dinamicamente abaixo apresenta todas as possibilidades permitidas até {{regra:dezenas-max}} dezenas multiplicadas pela tarifa unitária de {{fato:QN-02.preco}}.',
              fatos: ['QN-02'],
            },
            { tipo: 'tabela-apostas' },
          ],
        },
        {
          titulo: 'Continuidade pela Teimosinha e regras do Bolão',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Quem prefere automatizar a repetição do mesmo bilhete encontra na Teimosinha da Quina pacotes fechados de {{fato:QN-04.opcoes}} concursos seguidos. Essa funcionalidade permite manter exatamente os mesmos palpites ativos ao longo de diversas extrações sem depender de preenchimento manual antes de cada fechamento.',
              fatos: ['QN-04'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'No formato coletivo, o Bolão CAIXA aceita no mínimo {{fato:QN-05.cotasMin}} e no máximo {{fato:QN-05.cotasMax}} cotas, com até {{fato:QN-05.apostasMax}} apostas por recibo, investimento mínimo de {{fato:QN-05.minimo}} e fração inicial de {{fato:QN-05.cota}}, sujeito a tarifa de serviço de até {{fato:QN-05.tarifa}} nas lotéricas. Quando um grupo opta por volantes de sete, dez ou até {{fato:QN-01.max}} dezenas, o bolão divide o custo combinado em recibos individuais igualmente válidos para retirada de prêmio.',
              fatos: ['QN-01', 'QN-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Ao escolher mais de cinco dezenas no cartão, lembre que o valor cresce na exata proporção das combinações de cinco números contidas no grupo selecionado. Caso queira simular quantos conjuntos equivalentes um palpite gera, consulte a tabela acima antes de ir à lotérica.',
              fatos: ['QN-02'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Este portal não comercializa cotas nem intermedia registros oficiais. Utilize nosso conferidor dedicado da Quina para validar gratuitamente qualquer aposta múltipla já adquirida, comparar resultados passados e revisar suas combinações sem enviar dezenas a nenhum servidor ou serviço externo de publicidade.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'como-conferir': {
      titulo: 'Como conferir apostas da Quina',
      descricao:
        'Aprenda a checar Duque, Terno, Quadra e Quina, desdobramentos múltiplos e confira seus bilhetes localmente.',
      secoes: [
        {
          titulo: 'Verificação dos acertos e importância do Duque',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Na conferência da Quina, basta comparar suas dezenas com as {{regra:sorteadas}} bolas apuradas no concurso indicado no bilhete, independentemente da sequência em que saíram do globo. Uma particularidade marcante desta loteria é premiar já a partir de dois pontos: todas as categorias com {{fato:QN-03.faixas}} acertos garantem pagamento quando existem ganhadores ou acumulam quando vazias.',
              fatos: ['QN-03', 'QN-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Muitos apostadores olham rapidamente apenas para os acertos mais altos e deixam passar bilhetes com dois pontos certos. Contudo, o Duque costuma pagar valores recorrentes e acumula para o concurso seguinte na mesma categoria caso ninguém o acerte; por isso, confira com calma cada uma das cinco dezenas sorteadas antes de descartar o papel térmico impresso na unidade lotérica.',
              fatos: ['QN-03', 'QN-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Antes de guardar ou descartar um recibo, cheque também o número exato do concurso no cabeçalho e confirme se a aposta foi contratada via Teimosinha para {{fato:QN-04.opcoes}} concursos seguidos, conferindo o intervalo completo de edições cobertas pelo mesmo bilhete impresso e protegendo o papel contra umidade, atrito ou exposição ao calor.',
              fatos: ['QN-04'],
            },
          ],
        },
        {
          titulo: 'Premiação multiplicada em bilhetes com mais dezenas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Em volantes com seis até {{fato:QN-01.max}} marcações, um único acerto relevante desdobra-se em várias premiações simultâneas nas faixas contempladas. Por exemplo, acertar os cinco números sorteados dentro de uma aposta de seis dezenas garante uma Quina e mais cinco Quadras; já acertar quatro números nesse mesmo bilhete rende duas Quadras e quatro combinações premiadas de Terno; e acertar três números gera três Ternos somados a três Duques.',
              fatos: ['QN-01', 'QN-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Nosso motor analítico executa essa conta combinatória sem expandir milhares de linhas na tela, exibindo com clareza quantos prêmios você obteve em cada faixa e qual o valor correspondente segundo o rateio divulgado. Confira abaixo um caso real demonstrado com concurso verificado para visualizar como o cálculo funciona na prática.',
              fatos: ['QN-03'],
            },
            { tipo: 'exemplo-conferencia' },
          ],
        },
        {
          titulo: 'Privacidade garantida e comprovante oficial',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A conferência no portal acontece integralmente no código executado dentro do seu próprio navegador. Nenhuma dezena marcada ou colada é enviada ao servidor, registrada em logs ou salva em armazenamento local, garantindo privacidade absoluta para suas apostas individuais ou de bolões.',
              escopo: 'portal',
            },
            {
              tipo: 'paragrafo',
              texto:
                'Tenha em mente que o resultado exibido aqui possui caráter informativo e não substitui a apresentação do bilhete original na CAIXA dentro do prazo máximo de {{fato:QN-08.prazo}} a contar do sorteio, nem garante valores além daqueles divulgados oficialmente.',
              fatos: ['QN-08'],
            },
          ],
        },
      ],
    },

    'regras-e-premiacao': {
      titulo: 'Regras e faixas de premiação da Quina',
      descricao:
        'Rateio do prêmio bruto entre Quina, Quadra, Terno e Duque, reserva de final cinco, Quina de São João e prescrição.',
      secoes: [
        {
          titulo: 'Composição do prêmio bruto e divisão entre faixas',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Pelas normas oficiais da CAIXA, a Quina destina {{fato:QN-06.bruto}} da arrecadação total para formar o prêmio bruto de cada concurso. Desse montante, a divisão regular contempla as quatro faixas principais — {{fato:QN-03.faixas}} acertos — e separa duas parcelas cumulativas destinadas às edições especiais e aos concursos de terminação cinco.',
              fatos: ['QN-03', 'QN-06'],
            },
            { tipo: 'tabela-faixas' },
            {
              tipo: 'lista',
              itens: [
                'Quina (cinco acertos): concentra {{fato:QN-06.quina}} do prêmio bruto nos sorteios comuns para divisão igualitária entre os vencedores.',
                'Quadra (quatro acertos): recebe {{fato:QN-06.quadra}} para divisão proporcional entre os acertadores de quatro dezenas.',
                'Terno (três acertos): fica com {{fato:QN-06.terno}} do bolo premiado em cada extração ordinária.',
                'Duque (dois acertos): distribui {{fato:QN-06.duque}} entre todas as combinações que cravarem duas bolas.',
                'Reserva para concursos especiais: {{fato:QN-06.especiais}} são separados continuamente para reforçar edições especiais da modalidade.',
                'Reserva de final cinco e edição de junho: outros {{fato:QN-06.final5}} acumulam especificamente para a primeira faixa dos concursos com final cinco e do especial realizado em junho.',
              ],
              fatos: ['QN-03', 'QN-06'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Dentro de cada faixa de premiação, o total apurado divide-se de forma equivalente entre todas as apostas simples ganhadoras, contabilizando também as combinações múltiplas oriundas de volantes com até {{fato:QN-01.max}} dezenas marcadas ao custo base multiplicado de {{fato:QN-02.preco}}.',
              fatos: ['QN-01', 'QN-02', 'QN-03'],
            },
          ],
        },
        {
          titulo: 'Acumulação por faixa e Quina de São João',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Sempre que determinada faixa regular termina sem apostas vencedoras, o respectivo valor acumula para o concurso seguinte dentro da mesma faixa de premiação. Isso significa que tanto a Quina principal quanto o Duque, o Terno ou a Quadra podem carregar saldo próprio acumulado de uma edição para a próxima, elevando os prêmios individuais quando houver ganhador subsequente.',
              fatos: ['QN-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Uma vez por ano ocorre a Quina de São João, sorteio especial realizado anualmente em data próxima a {{fato:QN-09.dia}}. Nessa edição comemorativa, o rateio aplica uma distribuição própria em quatro faixas: {{fato:QN-09.quina}} na primeira faixa, {{fato:QN-09.quadra}} na segunda, {{fato:QN-09.terno}} na terceira e {{fato:QN-09.duque}} na quarta, absorvendo os acréscimos reservados ao longo do ciclo anterior.',
              fatos: ['QN-09'],
            },
          ],
        },
        {
          titulo: 'Prazo legal de resgate e espelhamento no portal',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Qualquer prêmio conquistado na Quina prescreve {{fato:QN-08.prazo}} depois da data oficial do sorteio correspondente, perdendo validade para recebimento após esse prazo regulamentar junto à CAIXA. Caso tenha dúvidas sobre cotas coletivas, lembre que no Bolão oficial — com valor mínimo de {{fato:QN-05.minimo}} e cotas individuais a partir de {{fato:QN-05.cota}} — o recebimento ocorre mediante apresentação do recibo individual emitido ao participante no ato da compra.',
              fatos: ['QN-05', 'QN-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Este portal limita-se a exibir os dados oficiais de rateio publicados após cada apuração encerrada, sem calcular projeções próprias de arrecadação futura ou probabilidade personalizada nem comercializar apostas, servindo exclusivamente para consulta informativa e conferência gratuita pelo próprio apostador.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'calendario-de-sorteios': {
      titulo: 'Calendário de sorteios e Quina de São João',
      descricao:
        'Veja o próximo concurso real previsto no snapshot, o ciclo de finais cinco e o cronograma da Quina de São João.',
      secoes: [
        {
          titulo: 'Próximo concurso e histórico real de extrações',
          blocos: [
            { tipo: 'proximo-concurso' },
            {
              tipo: 'paragrafo',
              texto:
                'O bloco acima apresenta o próximo concurso previsto e as datas reais dos últimos resultados capturados pelo sistema. Não exibimos tabela fixa de dias da semana ou horários de sorteio, garantindo que feriados nacionais e ajustes operacionais da CAIXA nunca gerem informações inconsistentes para o leitor que acompanha regularmente o calendário oficial da modalidade.',
              escopo: 'portal',
            },
          ],
        },
        {
          titulo: 'Edições regulares e reforço nos finais cinco',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Nos sorteios cotidianos da Quina, o valor mínimo por cartão de {{fato:QN-02.dezenas}} números é {{fato:QN-02.preco}}, com distribuição regular de {{fato:QN-06.quina}} na faixa principal, {{fato:QN-06.quadra}} na Quadra, {{fato:QN-06.terno}} no Terno e {{fato:QN-06.duque}} no Duque, além da possibilidade de acúmulo independente em qualquer uma dessas categorias de {{fato:QN-03.faixas}} acertos quando não há ganhadores.',
              fatos: ['QN-02', 'QN-03', 'QN-06', 'QN-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Quando a numeração do concurso termina em cinco, a parcela acumulada da reserva de {{fato:QN-06.final5}} reforça diretamente a primeira faixa da premiação, elevando o valor inicial dessas edições intermediárias sem alterar as regras básicas de conferência de Quadra, Terno e Duque nem o custo da aposta mínima dentro do universo de {{fato:QN-01.universo}} dezenas.',
              fatos: ['QN-01', 'QN-06'],
            },
          ],
        },
        {
          titulo: 'Ciclo anual da Quina de São João',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'O grande destaque anual do calendário é a Quina de São João, sorteio especial realizado anualmente em data próxima a {{fato:QN-09.dia}}, quando a faixa principal passa a concentrar {{fato:QN-09.quina}} do rateio especial, mantendo {{fato:QN-09.quadra}} na Quadra, {{fato:QN-09.terno}} no Terno e {{fato:QN-09.duque}} no Duque, com reforço dos {{fato:QN-06.especiais}} separados continuamente para concursos especiais. Para acompanhar vários concursos consecutivos ao longo do ciclo sem preencher novos bilhetes, vale utilizar a Teimosinha de {{fato:QN-04.opcoes}} extrações e observar o limite legal de {{fato:QN-08.prazo}} para retirada dos prêmios em canais oficiais da CAIXA.',
              fatos: ['QN-04', 'QN-06', 'QN-08', 'QN-09'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Consulte sempre o selo de atualização exibido no cabeçalho das páginas de resultado para saber o estado exato da coleta do concurso vigente e conferir as datas reais de cada edição encerrada antes de validar seus recibos físicos na rede lotérica credenciada.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'perguntas-frequentes': {
      titulo: 'Perguntas frequentes sobre a Quina',
      descricao:
        'Tire dúvidas sobre Duque, Quina de São João, concursos de final cinco, Bolão, Teimosinha e privacidade local.',
      perguntas: [
        {
          pergunta: 'Acertar apenas dois números (Duque) já dá direito a prêmio na Quina?',
          resposta:
            'Sim. As quatro categorias premiáveis da Quina abrangem {{fato:QN-03.faixas}} acertos, o que inclui o Duque com dois números corretos. Pelas regras de rateio da CAIXA, os acertadores do Duque dividem {{fato:QN-06.duque}} do prêmio bruto em concursos regulares e {{fato:QN-09.duque}} na Quina de São João.',
          fatos: ['QN-03', 'QN-06', 'QN-09'],
          comum: false,
        },
        {
          pergunta: 'Quando acontece a Quina de São João e como muda o rateio?',
          resposta:
            'A Quina de São João ocorre anualmente em data próxima a {{fato:QN-09.dia}}. Nessa edição especial, o rateio sobe para {{fato:QN-09.quina}} na primeira faixa, com {{fato:QN-09.quadra}} na segunda, {{fato:QN-09.terno}} na terceira e {{fato:QN-09.duque}} na quarta.',
          fatos: ['QN-09'],
          comum: false,
        },
        {
          pergunta: 'Qual a diferença dos concursos da Quina com final cinco?',
          resposta:
            'Nos concursos regulares, {{fato:QN-06.final5}} do prêmio bruto são acumulados especificamente para reforçar a primeira faixa das edições com terminação cinco e da edição especial de junho, enquanto {{fato:QN-06.especiais}} adicionais alimentam os concursos especiais.',
          fatos: ['QN-06'],
          comum: false,
        },
        {
          pergunta: 'O que acontece quando nenhuma aposta ganha na Quadra, no Terno ou no Duque?',
          resposta:
            'Na Quina, se qualquer uma das quatro faixas de {{fato:QN-03.faixas}} acertos terminar sem ganhadores em um concurso regular, o respectivo montante acumula para o concurso seguinte na mesma categoria de premiação, e não apenas na faixa principal.',
          fatos: ['QN-03', 'QN-07'],
          comum: false,
        },
        {
          pergunta: 'Quantas cotas e apostas são permitidas no Bolão da Quina?',
          resposta:
            'O Bolão oficial da Quina exige valor mínimo de {{fato:QN-05.minimo}} e cota a partir de {{fato:QN-05.cota}}. São aceitas de {{fato:QN-05.cotasMin}} a {{fato:QN-05.cotasMax}} cotas, com limite de até {{fato:QN-05.apostasMax}} apostas por bolão e possível tarifa de serviço adicional de até {{fato:QN-05.tarifa}} nas lotéricas.',
          fatos: ['QN-05'],
          comum: false,
        },
        {
          pergunta: 'Por quantos concursos dura a Teimosinha e qual o prazo de prescrição?',
          resposta:
            'Você pode repetir seu jogo na Teimosinha da Quina por {{fato:QN-04.opcoes}} concursos seguidos, mantendo a base de {{fato:QN-02.preco}} por extração simples. Caso seja premiado, lembre que os prêmios prescrevem {{fato:QN-08.prazo}} após a data oficial do sorteio correspondente.',
          fatos: ['QN-02', 'QN-04', 'QN-08'],
          comum: false,
        },
        {
          pergunta: 'Quantos números posso marcar no volante da Quina e como isso afeta o preço?',
          resposta:
            'O cartão da Quina permite escolher entre {{fato:QN-01.min}} e {{fato:QN-01.max}} números dentre os {{fato:QN-01.universo}} disponíveis. A aposta mínima de {{fato:QN-02.dezenas}} dezenas custa {{fato:QN-02.preco}}, e cada dezena extra acrescenta novas combinações simples multiplicadas por esse valor unitário.',
          fatos: ['QN-01', 'QN-02'],
          comum: false,
        },
        {
          pergunta: 'O conferidor envia minhas dezenas da Quina para algum servidor?',
          resposta:
            'Não. Toda a comparação dos seus jogos com o resultado oficial ocorre exclusivamente na memória do seu dispositivo enquanto a aba estiver aberta, sem transmissão externa nem armazenamento em banco ou cookies.',
          comum: true,
          escopo: 'portal',
        },
        {
          pergunta: 'Este portal possui vínculo com a CAIXA ou vende bilhetes da Quina?',
          resposta:
            'Não. Trata-se de uma iniciativa independente dedicada à leitura clara dos concursos públicos e conferência gratuita de palpites, sem venda de jogos nem substituição do comprovante físico oficial.',
          comum: true,
          escopo: 'portal',
        },
      ],
    },
  },
};
