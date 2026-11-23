/**
 * Conteúdo editorial factual da Lotomania (Etapa 4B; docs/19 §2, docs/18 §8.1/§8.3).
 *
 * - Números exclusivamente via `facts.ts` (V1, docs/07 §15.5) ou `rules.ts`.
 * - Fatos bloqueados (LM-09 prescrição, LM-10 bolão, LM-11 dias/horários) ficam de fora.
 * - `published` é derivado determinístico em `evaluatePublication`.
 */

import type { EditorialInput } from '../core/editorial';

export const lotomaniaEditorial: EditorialInput = {
  lottery: 'lotomania',
  paginas: {
    hub: {
      titulo: 'Lotomania: último resultado e panorama das regras',
      descricao:
        'Veja as vinte dezenas sorteadas da Lotomania, premiação inclusive para zero acertos, Aposta-espelho e conferência local.',
      secoes: [
        {
          titulo: 'O que torna a Lotomania singular entre as loterias',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A Lotomania utiliza uma matriz centesimal numerada de {{regra:universo-min}} até {{regra:universo-max}}, na qual cada aposta fixa exige exatamente {{fato:LM-01.marcados}} dezenas marcadas pelo valor único de {{regra:preco}}, verificado na página oficial em {{regra:preco-desde}}. Durante a extração, o globo sorteia {{fato:LM-01.sorteados}} bolas dentre todas as cem disponíveis.',
              fatos: ['LM-01', 'LM-02'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Sua tabela reúne sete níveis premiáveis: {{fato:LM-03.faixas}} acertos. Isso significa que errar todas as bolas sorteadas também garante retorno financeiro, pois a probabilidade de acertar nenhum número coincide exatamente com a de cravar os vinte pontos.',
              fatos: ['LM-03', 'LM-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Caso ninguém atinja a faixa de zero acertos, o saldo acumulado migra para a faixa máxima de vinte pontos no concurso posterior; nas demais categorias, o prêmio permanece acumulado na própria faixa. Recursos como a Aposta-espelho e a Teimosinha ampliam as formas de participação.',
              fatos: ['LM-04', 'LM-05', 'LM-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Navegue pelos links desta seção para consultar o passo a passo da Aposta-espelho, probabilidades oficiais e o conferidor gratuito no navegador.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    concurso: {
      titulo: 'Guia de interpretação deste concurso da Lotomania',
      descricao:
        'Entenda a apuração de vinte dezenas sorteadas, o pagamento para zero acertos e a regra especial de acumulação.',
      secoes: [
        {
          titulo: 'Leitura das vinte dezenas e destino dos prêmios',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Acima constam as {{regra:sorteadas}} dezenas sorteadas no globo entre {{fato:LM-01.universo}}, incluindo o par representado por {{regra:universo-min}} quando presente na extração. Cada bilhete concorrente compara exatamente {{fato:LM-01.marcados}} marcações contra esse resultado, buscando alcançar {{fato:LM-03.faixas}} acertos.',
              fatos: ['LM-01', 'LM-03'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Se o quadro de rateio não registrar ganhadores na faixa de zero acertos, a quantia correspondente transfere-se automaticamente para somar à primeira faixa, de vinte pontos, no concurso seguinte. Já em qualquer outra faixa sem vencedores, o saldo acumula dentro da mesma categoria, mantendo a aposta única em {{fato:LM-02.preco}}.',
              fatos: ['LM-02', 'LM-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Ao abrir o conferidor a partir desta página, o algoritmo local verifica tanto a contagem de acertos quanto a hipótese de nenhum ponto marcado, sem enviar seus números a nenhum serviço externo.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'como-jogar': {
      titulo: 'Como jogar na Lotomania',
      descricao:
        'Preenchimento fixo de cinquenta dezenas de zero-zero a noventa e nove, por que não há múltipla, Aposta-espelho e Teimosinha.',
      secoes: [
        {
          titulo: 'Cartela centesimal e quantidade fixa de marcações',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'No volante da Lotomania aparecem cem números distribuídos de {{regra:universo-min}} a {{regra:universo-max}}. Diferente de modalidades que permitem pagar mais para assinalar dezenas adicionais, aqui toda aposta possui tamanho único e obrigatório: o jogador seleciona exatamente {{regra:dezenas-min}} números, pagando sempre {{regra:preco}}, tarifa oficial verificada em {{regra:preco-desde}}.',
              fatos: ['LM-01', 'LM-02'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Como não existem apostas múltiplas com cinquenta e uma ou mais dezenas nesta loteria, quem deseja cobrir todo o espectro do cartão ou variar a cobertura recorre a dois mecanismos oficiais disponíveis no registro da CAIXA: a Aposta-espelho e a Teimosinha.',
              fatos: ['LM-01', 'LM-04', 'LM-05'],
            },
          ],
        },
        {
          titulo: 'Passo a passo no cartão físico ou eletrônico',
          blocos: [
            {
              tipo: 'lista',
              itens: [
                'Preencha exatamente {{fato:LM-01.marcados}} dezenas no quadro que vai de {{fato:LM-01.universo}}, lembrando que metade do volante fica marcada e metade livre.',
                'Verifique que o custo unitário permanece fixo em {{fato:LM-02.preco}}, sem variação por faixa de seleção.',
                'Avalie contratar uma Aposta-espelho caso queira registrar automaticamente outro jogo contendo justamente os {{fato:LM-05.outros}} números deixados em branco na cartela original.',
                'Se quiser concorrer com o mesmo conjunto em edições sucessivas, selecione a Teimosinha para {{fato:LM-04.opcoes}} concursos consecutivos.',
              ],
              fatos: ['LM-01', 'LM-02', 'LM-04', 'LM-05'],
            },
          ],
        },
        {
          titulo: 'Como funciona a Aposta-espelho na prática',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Ao solicitar a Aposta-espelho no mesmo ato da aposta principal, o sistema gera um segundo bilhete independente preenchendo automaticamente os outros {{fato:LM-05.outros}} números não utilizados na primeira cartela. Juntos, os dois comprovantes cobrem integralmente todas as cem dezenas do universo de {{fato:LM-01.universo}}, cada qual pagando {{fato:LM-02.preco}}.',
              fatos: ['LM-01', 'LM-02', 'LM-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Esse espelhamento cria uma relação matemática direta: se o jogo original acertar todas as {{fato:LM-01.sorteados}} bolas sorteadas, o bilhete espelho automaticamente marcará zero acertos e também será premiado na faixa especial, pois todas as dezenas extraídas estavam no primeiro cartão. Da mesma forma, acertos intermediários se dividem de maneira complementar entre os dois bilhetes.',
              fatos: ['LM-01', 'LM-03', 'LM-05'],
            },
          ],
        },
        {
          titulo: 'Uso consciente da Teimosinha e conferência no portal',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Na Teimosinha da Lotomania, o mesmo volante de {{fato:LM-01.marcados}} dezenas participa automaticamente por {{fato:LM-04.opcoes}} concursos seguidos, poupando o preenchimento repetido da grade extensa. Caso deseje jogar também com o conjunto espelho em sequência, cada comprovante segue sua própria vigência contratada multiplicada pelo preço unitário de {{fato:LM-02.preco}}.',
              fatos: ['LM-01', 'LM-02', 'LM-04', 'LM-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Lembre também que cada uma das dezenas sorteadas sai de um único globo carregado com bolas numeradas de {{fato:LM-01.universo}}, e todas as combinações de cinquenta números mantêm exatamente as mesmas probabilidades matemáticas oficiais de premiação.',
              fatos: ['LM-01', 'LM-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Este site não comercializa bilhetes nem oferece palpites automáticos com promessa de resultado. Para testar suas dezenas atuais ou conferir um jogo e seu espelho lado a lado, utilize gratuitamente o conferidor da Lotomania no navegador.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'como-conferir': {
      titulo: 'Como conferir apostas da Lotomania',
      descricao:
        'Saiba conferir cinquenta marcações incluindo o zero-zero, verificar zero acertos, checar Aposta-espelho e manter privacidade.',
      secoes: [
        {
          titulo: 'Atenção ao zero-zero e à faixa de nenhum acerto',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Conferir manualmente um cartão com {{fato:LM-01.marcados}} dezenas contra {{fato:LM-01.sorteados}} bolas sorteadas exige cuidado extra para não saltar números próximos, especialmente a dezena {{regra:universo-min}} localizada no fim ou início visual do volante. Um único dígito ignorado ou lido com pressa pode fazer diferença entre ficar fora da premiação ou alcançar quinze pontos, ou ainda alterar a leitura em um jogo próximo de zerar.',
              fatos: ['LM-01'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Igualmente importante é verificar se houve ausência total de coincidências: na Lotomania, marcar cinquenta dezenas e não acertar nenhuma das vinte sorteadas garante a faixa de zero acertos dentro do conjunto de {{fato:LM-03.faixas}} categorias pagantes. Em bilhetes da Teimosinha para {{fato:LM-04.opcoes}} edições, lembre-se de checar cada concurso da vigência impressa no topo do recibo antes de encerrar a guarda do comprovante.',
              fatos: ['LM-03', 'LM-04'],
            },
          ],
        },
        {
          titulo: 'Conferindo jogo original e Aposta-espelho sem confusão',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Como não existe aposta múltipla acima de cinquenta dezenas, cada comprovante da Lotomania rende no máximo uma faixa de premiação por sorteio. Entretanto, se você também adquiriu a Aposta-espelho com os outros {{fato:LM-05.outros}} números complementares, confira os dois recibos separadamente no mesmo concurso, pois ambos concorrem em pé de igualdade e podem ser premiados juntos em situações extremas — como quando um bilhete acerta os vinte números e o espelho soma zero acertos, ou quando o original atinge dezenove e o complementar acerta apenas uma bola sem faixa.',
              fatos: ['LM-03', 'LM-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Veja abaixo um exemplo real de apuração reproduzido no sistema a partir de concurso oficial verificado, demonstrando como o conferidor destaca tanto acertos altos quanto o cenário de zerado, permitindo validar rapidamente seus cartões de {{fato:LM-01.marcados}} números sem deixar escapar nenhuma faixa pagante.',
              fatos: ['LM-01', 'LM-03'],
            },
            { tipo: 'exemplo-conferencia' },
          ],
        },
        {
          titulo: 'Sigilo total no dispositivo e comprovante oficial',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Ao marcar suas cinquenta dezenas no volante digital deste portal ou usar o botão espelho na ferramenta, toda a validação permanece isolada na memória do navegador durante a sua sessão. Nada é transmitido ao servidor, registrado em logs de visitação, salvo em cookies ou gravado em armazenamento local, garantindo sigilo completo durante o uso.',
              escopo: 'portal',
            },
            {
              tipo: 'paragrafo',
              texto:
                'A leitura apresentada online atua somente como apoio informativo; para qualquer pagamento de prêmio, vale exclusivamente o bilhete oficial emitido pela CAIXA dentro das normas vigentes em seus canais oficiais, sem intermediação deste portal nem cobrança de qualquer taxa de conferência ou assinatura.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'regras-e-premiacao': {
      titulo: 'Regras, faixas de premiação e probabilidades da Lotomania',
      descricao:
        'Rateio oficial das sete faixas incluindo zero acertos, transferência de saldo acumulado e tabela de probabilidades da CAIXA.',
      secoes: [
        {
          titulo: 'Sete faixas premiáveis e pesos do prêmio bruto',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Na Lotomania, o prêmio bruto equivale a {{fato:LM-06.bruto}} da arrecadação total do concurso. Esse montante é repartido integralmente entre sete faixas distintas — {{fato:LM-03.faixas}} acertos — segundo percentuais fixados pela CAIXA, contemplando desde quem crava todas as {{fato:LM-01.sorteados}} bolas até quem não acerta nenhuma dentre as {{fato:LM-01.marcados}} marcadas em seu bilhete de {{fato:LM-02.preco}}.',
              fatos: ['LM-01', 'LM-02', 'LM-03', 'LM-06'],
            },
            { tipo: 'tabela-faixas' },
            {
              tipo: 'lista',
              itens: [
                'Vinte acertos (faixa máxima): recebe {{fato:LM-06.f20}} do prêmio bruto para rateio entre os acertadores da totalidade.',
                'Dezenove acertos: fica com {{fato:LM-06.f19}} do total destinado aos prêmios em cada apuração.',
                'Dezoito acertos: concentra {{fato:LM-06.f18}} da parcela premiada para divisão igualitária.',
                'Dezessete acertos: distribui {{fato:LM-06.f17}} aos vencedores dessa faixa intermediária.',
                'Dezesseis acertos: recebe {{fato:LM-06.f16}} para rateio entre os bilhetes contemplados.',
                'Quinze acertos: destina {{fato:LM-06.f15}} aos bilhetes com quinze pontos exatos.',
                'Zero acertos (nenhum número sorteado): reserva {{fato:LM-06.f0}} para quem errar todas as vinte bolas sorteadas.',
              ],
              fatos: ['LM-06'],
            },
          ],
        },
        {
          titulo: 'Regra especial de acumulação do zerado para os vinte pontos',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'A acumulação da Lotomania traz uma regra singular para a sétima faixa: quando ninguém termina o concurso com zero acertos, os {{fato:LM-06.f0}} correspondentes não permanecem parados nessa categoria — eles migram diretamente para reforçar a primeira faixa, de vinte acertos, na extração seguinte, somando-se aos {{fato:LM-06.f20}} originalmente alocados ao topo.',
              fatos: ['LM-06', 'LM-07'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Já nas faixas de vinte até quinze acertos, sempre que não houver bilhete premiado em determinada linha do rateio, o valor respectivo acumula na própria faixa para o próximo concurso. Essa mecânica explica por que concursos acumulados podem exibir premiações elevadas mesmo em faixas intermediárias quando não houve acertador na edição anterior.',
              fatos: ['LM-07'],
            },
          ],
        },
        {
          titulo: 'Probabilidades matemáticas oficiais por faixa',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Todas as combinações simples de {{fato:LM-01.marcados}} dezenas têm chance idêntica no sorteio aleatório conduzido em globo único de {{fato:LM-01.universo}}, sem qualquer tendência favorável a sequências específicas. Segundo a tabela oficial publicada pela CAIXA para um jogo unitário de {{fato:LM-02.preco}}, as chances de acerto são: {{fato:LM-08.p20}} para vinte acertos; {{fato:LM-08.p19}} para dezenove; {{fato:LM-08.p18}} para dezoito; {{fato:LM-08.p17}} para dezessete; {{fato:LM-08.p16}} para dezesseis; {{fato:LM-08.p15}} para quinze; e exatamente {{fato:LM-08.p0}} para zero acertos. Como cada bilhete cobre exatamente metade das cem dezenas do volante, inclusive na Aposta-espelho de {{fato:LM-05.outros}} números, todas as faixas mantêm total simetria e transparência matemática verificável.',
              fatos: ['LM-01', 'LM-02', 'LM-05', 'LM-08'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Para detalhes operacionais não constantes na página oficial consultada — como eventuais modalidades coletivas, procedimentos específicos de pagamento ou prazos regulamentares de retirada — recomenda-se verificar diretamente nos canais oficiais da operadora CAIXA antes de apostar ou resgatar prêmios. Este portal reproduz apenas dados públicos já conferidos e não faz promessas ou previsões estatísticas de resultado futuro.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'calendario-de-sorteios': {
      titulo: 'Calendário de sorteios e acompanhamento da Lotomania',
      descricao:
        'Consulte o próximo concurso previsto no histórico real e entenda a continuidade via Teimosinha e acumulação entre edições.',
      secoes: [
        {
          titulo: 'Próximo concurso e histórico real das extrações',
          blocos: [
            { tipo: 'proximo-concurso' },
            {
              tipo: 'paragrafo',
              texto:
                'O resumo estrutural acima mostra o próximo concurso previsto e as datas reais dos últimos sorteios coletados pelo portal diretamente dos registros oficiais divulgados após cada extração. Optamos por não publicar tabelas fixas de dias da semana ou horários rígidos porque alterações operacionais e feriados nacionais podem modificar a agenda oficial sem aviso prévio, garantindo que você acompanhe somente datas confirmadas em apuração real.',
              escopo: 'portal',
            },
          ],
        },
        {
          titulo: 'Continuidade de jogos pela Teimosinha e ciclo de acumulação',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Quem deseja participar de múltiplas edições sucessivas sem refazer a marcação das {{fato:LM-01.marcados}} dezenas no cartão pode utilizar a Teimosinha, mantendo exatamente o mesmo jogo válido por {{fato:LM-04.opcoes}} concursos consecutivos ao custo base de {{fato:LM-02.preco}} por extração registrada. Esse recurso acompanha igualmente a Aposta-espelho quando contratada para cobrir os outros {{fato:LM-05.outros}} números deixados livres no volante original.',
              fatos: ['LM-01', 'LM-02', 'LM-04', 'LM-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'De um concurso para o outro, o saldo dos prêmios não distribuídos segue duas rotas distintas definidas pela CAIXA entre as {{fato:LM-03.faixas}} faixas: na faixa de zero acertos, qualquer prêmio sem ganhador soma imediatamente aos {{fato:LM-06.f20}} da faixa de vinte pontos da edição seguinte; já nas faixas entre quinze e vinte acertos, eventual saldo sem vencedor acumula na mesma categoria de origem para a extração posterior.',
              fatos: ['LM-03', 'LM-06', 'LM-07'],
            },
          ],
        },
        {
          titulo: 'Acompanhamento de datas e segurança na consulta',
          blocos: [
            {
              tipo: 'paragrafo',
              texto:
                'Cada página de concurso neste portal registra a data oficial em que as {{regra:sorteadas}} dezenas foram sorteadas no universo de {{fato:LM-01.universo}}, facilitando a conferência retroativa de bilhetes antigos ou de séries contratadas em sequência contínua pela Teimosinha de {{fato:LM-04.opcoes}} concursos seguidos, incluindo a verificação tanto da aposta principal quanto da Aposta-espelho de {{fato:LM-05.outros}} números.',
              fatos: ['LM-01', 'LM-04', 'LM-05'],
            },
            {
              tipo: 'paragrafo',
              texto:
                'Antes de descartar qualquer comprovante após consultar o histórico completo ou o selo de atualização do portal, confira sempre o número do concurso impresso no recibo físico oficial e valide informações operacionais complementares diretamente junto aos canais autorizados da CAIXA para evitar qualquer equívoco durante a conferência.',
              escopo: 'portal',
            },
          ],
        },
      ],
    },

    'perguntas-frequentes': {
      titulo: 'Perguntas frequentes sobre a Lotomania',
      descricao:
        'Respostas sobre prêmio para zero acertos, Aposta-espelho, ausência de apostas múltiplas, probabilidades e privacidade local.',
      perguntas: [
        {
          pergunta: 'Como funciona o prêmio para zero acertos na Lotomania?',
          resposta:
            'Entre as sete faixas de {{fato:LM-03.faixas}} pontos, a sétima premia quem marca {{fato:LM-01.marcados}} dezenas e não acerta nenhuma das {{fato:LM-01.sorteados}} sorteadas. Essa faixa recebe {{fato:LM-06.f0}} do prêmio bruto e possui exatamente a mesma probabilidade matemática de {{fato:LM-08.p0}} que a faixa principal de vinte acertos.',
          fatos: ['LM-01', 'LM-03', 'LM-06', 'LM-08'],
          comum: false,
        },
        {
          pergunta: 'Para onde vai o dinheiro se ninguém ganhar na faixa de zero acertos?',
          resposta:
            'Pela regra oficial da Lotomania, quando não há aposta com zero acertos em um concurso, a fatia de {{fato:LM-06.f0}} não acumula na própria linha de zero pontos: ela é transferida para somar à primeira faixa, de vinte acertos, no concurso seguinte.',
          fatos: ['LM-06', 'LM-07'],
          comum: false,
        },
        {
          pergunta: 'O que é e como funciona a Aposta-espelho na Lotomania?',
          resposta:
            'A Aposta-espelho é um novo registro gerado automaticamente pelo sistema contendo exatamente os outros {{fato:LM-05.outros}} números de {{fato:LM-01.universo}} que ficaram desmarcados na sua aposta original. Os dois bilhetes concorrem de forma independente no mesmo concurso oficial e cada um custa {{fato:LM-02.preco}}.',
          fatos: ['LM-01', 'LM-02', 'LM-05'],
          comum: false,
        },
        {
          pergunta: 'Por que a probabilidade de acertar vinte números é igual à de acertar zero?',
          resposta:
            'Porque em cada aposta você escolhe metade do volante de {{fato:LM-01.universo}}, deixando exatamente {{fato:LM-05.outros}} números marcados e {{fato:LM-05.outros}} sem marcação. A chance matemática de todas as {{fato:LM-01.sorteados}} bolas caírem dentro das escolhidas é idêntica à de caírem integralmente nas não escolhidas, ambas em {{fato:LM-08.p20}}.',
          fatos: ['LM-01', 'LM-05', 'LM-08'],
          comum: false,
        },
        {
          pergunta:
            'Por que não existe aposta múltipla com mais de cinquenta dezenas na Lotomania?',
          resposta:
            'Porque a Lotomania adota formato único de jogo: toda aposta exige a marcação fixa de {{fato:LM-01.marcados}} dezenas e custa {{fato:LM-02.preco}}. Em vez de expandir o volante, o jogador pode optar pela Aposta-espelho para cobrir os outros {{fato:LM-05.outros}} números restantes do cartão.',
          fatos: ['LM-01', 'LM-02', 'LM-05'],
          comum: false,
        },
        {
          pergunta: 'Quais são as opções de Teimosinha disponíveis na Lotomania?',
          resposta:
            'A CAIXA disponibiliza a Teimosinha para repetir automaticamente sua aposta de {{fato:LM-01.marcados}} números por {{fato:LM-04.opcoes}} concursos consecutivos, mantendo o preço unitário de {{fato:LM-02.preco}} multiplicado pela quantidade de edições escolhida sem necessidade de preencher novos bilhetes físicos a cada sorteio.',
          fatos: ['LM-01', 'LM-02', 'LM-04'],
          comum: false,
        },
        {
          pergunta: 'Como funciona a privacidade ao digitar cinquenta dezenas no conferidor?',
          resposta:
            'Seus números não saem do dispositivo em nenhum momento durante a conferência. A checagem completa dos acertos — inclusive da faixa de zero pontos — roda localmente no navegador, sem gravar dezenas em servidor, histórico remoto ou cookies.',
          comum: true,
          escopo: 'portal',
        },
        {
          pergunta: 'O portal realiza venda de bilhetes da Lotomania ou substitui a lotérica?',
          resposta:
            'Não. O site oferece apenas consulta informativa aos concursos públicos e conferência gratuita no navegador, sem comercializar apostas nem substituir o bilhete físico impresso para retirada de prêmios nos canais oficiais autorizados pela CAIXA.',
          comum: true,
          escopo: 'portal',
        },
      ],
    },
  },
};
