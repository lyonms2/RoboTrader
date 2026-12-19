"use client";
import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Card, EmptyState, Fold } from "./ui";

// Manual de uso (Mais > Ajuda): passo a passo curto de cada parte do site, com busca. O membro so ve o que existe para ele.
// Caminhos da navegacao nova (redesign de 24/11/2026): Inicio, Mes, + (Lancar), Patrimonio e Mais.
type Topic = { title: string; intro?: string; steps: string[]; tips?: string[]; owner?: boolean; robo?: boolean; member?: boolean };

const START: string[] = [
  "Cadastre suas contas e informe o saldo de hoje (botão ＋ → Conta / saldo de hoje).",
  "Importe o extrato do banco do mês (botão ＋ → Importar extrato do banco).",
  "Resolva o que aparecer em \"Para revisar\", no Mês: é o que deixa os números certos.",
  "Cadastre seus cartões, as compras parceladas e as assinaturas (Patrimônio → Dívidas → Cartões).",
  "Cadastre as contas de todo mês: aluguel, luz, internet (Mês → Contas do mês → + conta).",
  "Cadastre investimentos e bens (Patrimônio → Investimentos e Patrimônio → Bens).",
  "Pronto: o Início mostra o patrimônio e o que vence, e Meu plano mostra como você está e o que corrigir.",
];

const TOPICS: { group: string; items: Topic[] }[] = [
  { group: "Contas e lançamentos", items: [
    { title: "Cadastrar uma conta e informar o saldo", steps: [
      "Toque no botão ＋ e escolha \"Conta / saldo de hoje\" (ou Patrimônio → Resumo → \"+ conta\").",
      "Digite o nome da conta (ex.: Conta do salário).",
      "Informe o saldo que aparece no app do banco e o dia desse saldo.",
      "Toque em Salvar.",
    ], tips: [
      "\"Conta sem extrato\" é para conta de outra pessoa, vale-alimentação ou dinheiro: começa em zero e só muda com o que você lança.",
      "Se o \"início do mês\" aparecer negativo, quase sempre faltam saídas lançadas: importe o extrato do mês inteiro.",
    ] },
    { title: "Importar o extrato do banco", steps: [
      "No app do banco, exporte o extrato em OFX ou CSV.",
      "Toque no botão ＋ → \"Importar extrato do banco\" e escolha o arquivo.",
      "Confira a conta de destino e as categorias sugeridas.",
      "Desmarque o que aparecer como \"já importado\" ou \"parece repetido\" e confirme.",
    ], tips: ["O arquivo é lido no seu navegador; só os lançamentos escolhidos são gravados."] },
    { title: "Lançar um gasto, uma entrada ou uma transferência à mão", steps: [
      "Toque no botão ＋ e escolha Gasto, Entrada ou Transferência.",
      "Preencha data, descrição e valor.",
      "Confira a categoria e a conta e toque em Lançar.",
    ] },
    { title: "Trocar a categoria, alterar ou dividir um lançamento", steps: [
      "No Mês, toque no lançamento: abre uma folha com a categoria, as ligações e os botões. Para achar um lançamento antigo, use a busca no topo de Lançamentos (procura em todos os meses, inclusive compras no cartão).",
      "Categoria: os iguais do mês mudam juntos e o site lembra para as próximas importações.",
      "\"Alterar dados\": muda data, descrição, valor, sentido (entrou/saiu) e conta.",
      "\"Dividir\": separa um valor cheio em partes (ex.: aluguel, água, luz e internet), cada uma com a sua categoria. \"Desfazer divisão\" volta ao original.",
    ] },
    { title: "Criar, renomear e excluir categorias suas", steps: [
      "Para criar: no seletor de categoria, escolha \"+ nova categoria de gasto\" (ou de entrada).",
      "Para renomear ou excluir: no fim do Mês, abra \"Categorias e como funciona\".",
      "Renomear muda o nome em todos os lançamentos e cadastros. Excluir passa o que estava nela para \"Outros\" (ou \"Outras entradas\").",
    ], tips: ["Cada pessoa pode ter até 20 categorias suas."] },
    { title: "Entender as cores e o que conta como gasto", steps: [
      "Verde: entrada (renda). Vermelho: gasto. Azul: dinheiro seu mudando de lugar (cofrinho, transferência entre suas contas, cripto).",
      "Compra no cartão não entra no mês da compra: o que conta é o pagamento da fatura.",
      "Guardar ou resgatar do cofrinho não é gasto nem renda, mas mexe no saldo da conta.",
    ] },
  ] },
  { group: "Contas do mês e gastos fixos", items: [
    { title: "Cadastrar um gasto fixo", steps: [
      "No Mês, em \"Contas do mês\", toque em \"+ conta\" (ou botão ＋ → Conta a pagar) e escolha \"Todo mês\".",
      "Informe descrição, valor, dia, categoria e o mês em que começa.",
      "Se o valor muda todo mês (luz, água), marque essa opção: a previsão usa a média.",
      "Se tem reajuste anual (aluguel), escolha o mês: o site avisa quando chegar.",
    ], tips: ["Mudou o valor? Toque no nome da conta e diga a partir de quando: os meses anteriores ficam com o valor antigo."] },
    { title: "Entrada fixa (aluguel recebido, salário...)", steps: [
      "No Mês, em \"Contas do mês\", toque em \"+ entrada\" (ou botão ＋ → Entrada fixa).",
      "Informe descrição, valor, dia em que costuma cair e categoria. Sem mês de fim, ela continua todo mês.",
      "Se o valor muda todo mês, marque essa opção (a previsão usa a média).",
      "Ela aparece como a receber até a entrada vir no extrato, ou toque em \"Recebi\".",
    ] },
    { title: "Lançar uma conta a pagar (ainda não paga)", steps: [
      "Botão ＋ → Conta a pagar → \"Uma vez só\".",
      "Informe descrição, valor, vencimento e categoria.",
      "Ela aparece em \"Contas do mês\" como a pagar e entra nos avisos, mas só conta como gasto quando você pagar.",
    ], tips: ["Se o mês virar sem pagar, ela continua aparecendo como atrasada no mês atual."] },
    { title: "Pagar uma conta do mês", steps: [
      "No Mês, em \"Contas do mês\", toque em \"Pagar\" na conta.",
      "Se já veio no extrato, toque no lançamento (o \"parece ser\" aparece no topo).",
      "Se não vem em extrato, escolha com que conta ou cartão pagou, o valor e a data, e toque em \"Lançar o pagamento\".",
      "Outra pessoa pagou com o dinheiro dela? Escolha o nome dela em \"Pagou com\": abate o que ela te deve.",
      "No topo do Mês, \"A receber\" soma as entradas fixas e as parcelas de quem te deve que ainda não caíram; a linha embaixo mostra quanto deve sobrar no fim do mês.",
    ], tips: ["Ligou errado? Toque na conta paga em \"ver as contas pagas\" e altere."] },
    { title: "Somar alguns lançamentos ou simular valores", steps: [
      "Somar: em Lançamentos, toque em \"somar\" e depois nos lançamentos. A barra embaixo mostra entradas, saídas e o total.",
      "Simular: no menu \"…\" ao lado do mês, escolha \"Simular valores\" e digite valores que ainda não aconteceram.",
    ], tips: ["Nada disso é salvo: é só para fazer a conta na hora."] },
  ] },
  { group: "Lista de compras", items: [
    { title: "Usar a lista de compras do mercado", steps: [
      "Em Mais → Lista de compras, escreva os itens (vários de uma vez, separados por vírgula: \"arroz, 2 leite, café\").",
      "No mercado, marque o que já pegou: o item vai para o fim da lista. O preço é opcional e estima o total.",
      "Ao terminar, toque em \"Terminei: lançar o gasto\", informe o valor do cupom e com o que pagou: a compra entra no Mês (Mercado).",
      "Os itens que você mais usa aparecem em \"Frequentes\" para adicionar com um toque.",
    ] },
    { title: "Salvar o preço dos produtos e ver se está caro", steps: [
      "Digite o preço de um item da lista: ele fica salvo no produto, com a data.",
      "Na próxima lista, o item já vem com o último preço. Mudou o preço? O site compara: menor preço, barato, na média ou caro (+%).",
      "Em \"Produtos salvos\", toque num produto para abrir a ficha: o histórico de preços com data e mercado, o menor, a média e o maior.",
      "Errou um preço? Na ficha, use o lápis para corrigir valor, data ou mercado, a lixeira para apagar, ou a seta para mover o preço para o produto certo.",
      "Dois nomes para o mesmo produto? Use \"Juntar com outro produto\" (ou renomeie para o nome do outro). Na lista, \"ver histórico\" abre a ficha do item.",
    ], tips: ["Use sempre o mesmo nome e o preço da mesma unidade (ex.: o pacote de 5 kg), para a comparação fazer sentido."] },
    { title: "Lista de compras inteligente", steps: [
      "Mercado de hoje: escolha no topo da lista; os preços digitados ficam com o mercado e a tabela mostra onde cada produto saiu mais barato.",
      "Tamanho e grupo (na ficha do produto): com o tamanho aparece o preço por kg/litro. Produtos no mesmo grupo (ex.: \"Café 500 g\") ficam juntos, e o mais barato por kg/litro é marcado. O site não junta produtos sozinho.",
      "Nota fiscal: o item que você já ligou antes vem \"ligado\"; o resto vem como produto novo, com \"parece ser X\" para você confirmar.",
      "Depois de 2 compras terminadas, o site sabe de quanto em quanto tempo você compra cada coisa e mostra \"Está na hora de comprar\".",
      "\"Bom para estocar\": item que você compra sempre, no menor preço da sua história.",
      "Sua inflação no mercado: quanto os seus produtos subiram em 3, 6 e 12 meses, ao lado do IPCA.",
    ] },
  ] },
  { group: "Orçamento e metas", items: [
    { title: "Definir um orçamento por categoria", steps: [
      "No Mês, abra \"Orçamento\" e toque em \"+ categoria\".",
      "Escolha a categoria de gasto e o limite por mês (ex.: Alimentação R$ 600) e salve.",
      "A barra mostra quanto já foi e quanto sobra (amarela aos 80%, vermelha quando passa). Para mudar ou remover, toque em \"alterar\" (0 remove).",
    ], tips: ["Conta o que saiu da conta e as compras no cartão feitas no mês, cada uma na sua categoria. O pagamento da fatura não entra: as compras dela já contaram."] },
    { title: "Planejar quanto gastar na fatura de um cartão", steps: [
      "Em Patrimônio → Dívidas → Cartões, toque no lápis ao lado do cartão (ou em \"alterar\" no Orçamento do Mês).",
      "Preencha \"Planejado por fatura\" (ex.: R$ 1.500) e salve.",
      "A fatura mostra a barra do planejado e Meu plano avisa: aos 80% em \"Bom saber\", acima de 100% em \"O que corrigir\".",
    ], tips: ["É outro jeito de olhar as mesmas compras: não se soma ao orçamento por categoria."] },
    { title: "Criar uma meta de economia", steps: [
      "Em Patrimônio → Resumo, no bloco \"Metas\", toque em \"+ nova meta\".",
      "Dê um nome, diga quanto quer juntar e, se quiser, até quando.",
      "Escolha um cofrinho ou investimento para o progresso andar sozinho, ou informe o valor à mão.",
    ], tips: ["Com prazo, o site mostra quanto guardar por mês para chegar lá."] },
  ] },
  { group: "Cartões e empréstimos", items: [
    { title: "Lançar uma compra no cartão", steps: [
      "Toque no botão ＋ → \"Compra no cartão\" (ou, em Patrimônio → Dívidas → Cartões, \"Nova compra\").",
      "Preencha data, descrição, valor total e o número de parcelas.",
      "Para assinatura (cobra todo mês até cancelar), marque \"Assinatura\" em vez de parcelas.",
    ], tips: ["Embaixo da fatura aparece o melhor dia para comprar: a compra já cai na fatura seguinte."] },
    { title: "Importar a fatura do cartão (PDF, OFX ou CSV)", intro: "O arquivo é lido no seu aparelho: nada é enviado.", steps: [
      "Em Patrimônio → Dívidas → Cartões, toque em \"Importar fatura\" (ou botão ＋ → Importar fatura do cartão) e escolha o arquivo do banco. PDF com senha: digite a senha, que não fica guardada.",
      "Confira o cartão, o mês e o total que o banco cobra. O selo verde diz que a soma das linhas é igual ao total.",
      "Responda o que coincide com o que você já tinha: compra lançada, parcela, assinatura ou algo que não veio. A resposta provável já vem marcada.",
      "Confira as categorias das novas e toque em \"Importar fatura\".",
    ], tips: [
      "Sem arquivo? \"Colar o texto da fatura\" também funciona.",
      "A leitura de PDF está em teste: cada banco desenha de um jeito. Se a soma não bater, corrija a linha em dúvida, digite a que faltou ou lance um ajuste.",
      "O pagamento da fatura anterior vem desmarcado: ele já conta pela sua conta do banco.",
    ] },
    { title: "A soma da fatura não bateu", steps: [
      "Veja se aparece \"Uma linha ficou em dúvida\": corrija o valor e toque em \"Usar esta linha\".",
      "Sem dúvida na tela, compare com a fatura e use \"Faltou alguma linha?\" para digitar a que falta.",
      "Se compras e estornos vieram trocados (OFX ou CSV), toque em \"inverter sinais\".",
      "\"Copiar relato do erro\" gera um texto só com a forma das linhas, sem valores, nomes nem datas, para você enviar ao suporte.",
    ] },
    { title: "Desfazer uma importação de fatura", steps: [
      "Em Patrimônio → Dívidas → Cartões, abra a fatura importada e toque em \"desfazer a importação\".",
      "Saem os lançamentos que entraram, e o que foi ligado, mudado ou apagado volta a ser como era.",
    ], tips: ["Vale para a última importação de cada cartão."] },
    { title: "Pagar a fatura", steps: [
      "Em Patrimônio → Dívidas → Cartões, escolha o cartão e toque em \"Pagar fatura\".",
      "Informe o valor, a data e a conta. Se o pagamento já está no extrato importado, escolha \"não lançar saída\".",
    ] },
    { title: "Cadastrar e pagar um empréstimo", steps: [
      "Em Patrimônio → Dívidas → Empréstimos, toque em \"+ empréstimo\" e informe parcela, quantidade, primeiro mês e dia.",
      "Toque no empréstimo para ver as parcelas. Use \"Pagar parcela\" ou \"Adiantar parcelas\".",
    ] },
  ] },
  { group: "A receber", items: [
    { title: "Alguém me deve em parcelas", steps: [
      "Em Patrimônio → Dívidas → A receber, toque em \"+ a receber\".",
      "Escolha \"Emprestei dinheiro\" ou \"Vendi / prestei serviço\" e informe as parcelas.",
      "Quando a pessoa pagar, o Pix com o nome dela é reconhecido sozinho; ou toque em \"Recebi\".",
    ] },
    { title: "Conta com uma pessoa (saldo que sobe e desce)", steps: [
      "Em \"+ a receber\", escolha \"Conta com a pessoa\" e informe quanto ela deve hoje.",
      "Pagou algo por ela? Mude a categoria do lançamento para \"Emprestei dinheiro\" e escolha a pessoa.",
      "Ela pagou uma conta sua (ex.: condomínio)? Na folha Pagar da conta, escolha o nome dela: conta como seu gasto, sem sair da sua conta.",
    ] },
  ] },
  { group: "Investimentos e bens", items: [
    { title: "Cadastrar investimentos", steps: [
      "Em Patrimônio → Investimentos, toque em \"+ Investimento\".",
      "Escolha o tipo: cofrinho (saldo + % do CDI), Tesouro, ação/FII/ETF (código + quantidade) ou outro.",
      "Toque em \"Atualizar cotações\" para trazer preços e proventos.",
      "Cofrinho com duas taxas (uma parte rende mais)? Marque \"Uma parte do saldo rende outra taxa\" e informe o valor e o % dessa parte.",
    ], tips: ["Se o app do banco mostra o valor já sem IR, o site (que calcula o bruto) fica um pouco acima: atualize o saldo de vez em quando.", "Aplicações e resgates do extrato (categoria Investimento) ligados a um cofrinho somam e descontam o saldo dele sozinhos."] },
    { title: "O saldo do cofrinho não bate com o banco: conferir", steps: [
      "O site estima o cofrinho: o saldo que você informou, mais o CDI de cada dia útil, mais os depósitos e resgates do extrato ligados a ele.",
      "Ele se afasta do banco quando o app mostra o valor já sem IR, quando você guarda ou resgata direto no app (sem passar pelo extrato) ou quando o % do CDI é outro.",
      "Para acertar: em Patrimônio → Investimentos, toque no cofrinho e use \"Conferir com o app do banco\": digite o valor que o app mostra hoje. Ele vira o novo saldo e o site mostra a diferença.",
      "Conferindo duas vezes (com alguns dias entre elas), o site calcula quanto do CDI rendeu de verdade e sugere \"usar X%\". Se o app mostra o saldo já sem IR, escolha \"Líquido\".",
      "Diferença grande quase sempre é um movimento que não está ligado ao cofrinho: ligue o lançamento no Mês (categoria Investimento, com o destino).",
    ], tips: ["Meu plano lembra de conferir (em \"Arrumar os dados\") quando passa de 30 dias da última conferência."] },
    { title: "Crescimento: estou ficando mais rico?", steps: [
      "Em Patrimônio → Crescimento, veja quanto da mudança foi dinheiro guardado, quanto foi rendimento e quanto foi o dólar (para quem tem carteira cripto).",
      "Se a carteira mudar de valor sem explicação, o site pergunta: você colocou ou tirou dinheiro, ou foi ganho ou perda? Sem resposta, o valor fica em \"A confirmar\".",
      "\"Está valendo a pena?\" compara seus investimentos com a inflação (IPCA) e o CDI do mesmo período. Aparece com 30 dias de histórico.",
      "Em \"Onde você chega\", escolha 5, 10 ou 20 anos e arraste o valor guardado por mês. Os valores são em dinheiro de hoje.",
    ], tips: ["Se um cadastro novo fez o patrimônio pular, use \"Começar em\" para a conta partir desse dia. Vale também para o gráfico do Início, e nada é apagado."] },
    { title: "Alocação alvo: organizar os aportes", steps: [
      "Em Patrimônio → Investimentos → Estratégia, toque em \"Definir alvo\" e escolha a % de cada classe: renda fixa, ações, FIIs... A soma precisa dar 100%.",
      "\"Preencher com a carteira de hoje\" copia as % atuais como ponto de partida; ajuste do seu jeito. O site não sugere números.",
      "A reserva de emergência vem antes e fica fora das %: escolha a meta em meses de gasto.",
      "Na rosca, o anel de fora é o alvo e o de dentro é a carteira. Cada classe mostra quanto falta (ou quanto passou) do alvo.",
      "Em \"Quanto vai investir agora?\", digite o valor: o site mostra quanto vai para a reserva e para cada classe abaixo do alvo, sem vender nada.",
    ], tips: ["É organização da sua própria divisão, não recomendação de investimento. Nada é lançado: é só a conta."] },
    { title: "Comparar seus investimentos com o CDI", steps: [
      "Em Patrimônio → Investimentos, toque no Tesouro ou na ação.",
      "Informe o preço médio e a data da compra e salve.",
      "Em Carteira, abra \"Comparação com o CDI\": mostra quanto rendeu (com proventos) e quanto o mesmo dinheiro teria rendido a 100% do CDI.",
    ], tips: ["Comprou em várias datas? Use a data da primeira compra: a comparação fica aproximada. Menos de 3 meses diz pouco."] },
    { title: "Dividendos: quanto você recebe e de onde vem", steps: [
      "Em Patrimônio → Investimentos → Dividendos, o site mostra o que caiu em 12 meses, a média por mês e quanto isso cobre do seu gasto.",
      "Com o extrato da B3, vale o que caiu de verdade. Sem ele, o site estima pela data ex (o primeiro dia em que quem compra já não recebe) e precisa da data da compra.",
      "Toque num mês para ver o valor e num papel para ver cada pagamento. \"De onde vem a renda\" mostra quanto depende de cada empresa ou tipo.",
      "Vendeu o papel? O que ele pagou nos últimos 12 meses continua no total, mas fora dos percentuais.",
      "Se os 12 meses passam de 1,5 vez a mediana dos 3 anos anteriores, o site avisa \"fora do padrão\" e a renda esperada usa a mediana.",
    ], tips: ["É estimativa antes de imposto, com fonte e data na tela. Não é recomendação de investimento."] },
    { title: "Dá para contar com ele? (dados da CVM)", steps: [
      "Em Dividendos, toque numa ação: o site mostra quanto a empresa pagou e lucrou em cada ano, em quantos anos pagou e quantas quedas teve.",
      "O aviso amarelo aparece quando ela pagou mais do que lucrou, pagou num ano de prejuízo ou pagou mais de 1,5 vez a mediana dos 4 anos anteriores.",
      "\"Saúde da empresa\" mostra lucro, caixa das operações e dívida líquida do último ano fechado. Em banco, seguradora e bolsa a dívida líquida não se aplica.",
    ], tips: ["São fatos das demonstrações entregues à CVM, com o ano na tela. O site não dá nota nem diz o que comprar ou vender."] },
    { title: "Minha régua e imposto dos dividendos", steps: [
      "Em Dividendos, \"Minha régua\": escolha quanto quer receber por ano (6%, 8%, 10% ou 12%). Para cada papel, o site mostra até que preço a mediana por cota dos últimos 5 anos daria essa taxa, e quanto ela dá com o preço de hoje.",
      "Papel com menos de 3 anos pagando não entra na conta.",
      "\"Imposto\" mostra o maior valor que uma mesma empresa pagou num mês. Acima de R$ 50 mil no mês, a empresa retém 10% do total (Lei 15.270/2025).",
    ], tips: ["A régua é a sua conta, não preço justo nem recomendação de investimento. Para imposto com valores grandes, confirme com um contador."] },
    { title: "Importar o extrato da B3", steps: [
      "Na Área do Investidor da B3, em Extratos, baixe em Excel a Movimentação (desde a primeira compra, se puder) e a Posição de hoje.",
      "Em Patrimônio → Investimentos → Dividendos, toque em \"Importar extrato\" e escolha os arquivos juntos.",
      "Responda o que for diferente do que você cadastrou e confira a prova: a quantidade calculada precisa bater com a sua posição na B3.",
      "Importe. Reimportar o mesmo período não duplica, e \"desfazer a importação\" fica na própria parte Dividendos.",
    ], tips: ["O arquivo é lido no seu aparelho e não é enviado: só os movimentos que você importar ficam na sua conta.", "A leitura está em teste: o que o site não entende aparece na tela e fica de fora."] },
    { title: "Cadastrar bens (imóvel, veículo)", steps: [
      "Em Patrimônio → Bens, toque em \"Imóvel ou veículo\".",
      "Informe o valor estimado e, se quiser, quanto valoriza ou deprecia por ano.",
    ] },
  ] },
  { group: "Meu plano", items: [
    { title: "Ver como estou e o que corrigir", steps: [
      "Abra Meu plano (menu lateral no computador; Mais → Meu plano no celular, ou o cartão \"Sua situação\" do Início).",
      "Situação: 5 pilares (sobra do mês, contas em dia, dívidas, reserva e metas). Toque num deles para ver a conta e as faixas.",
      "O que corrigir: do mais grave ao mais caro. O botão abre o lugar do conserto, e o problema some sozinho quando os dados mostram que resolveu.",
      "\"Adiar\" esconde por 7, 15 ou 30 dias; ele fica em \"Adiados\" até voltar.",
      "Arrumar os dados: o que falta para os números ficarem certos (extrato velho, lançamento para revisar, cofrinho sem conferir).",
    ], tips: ["\"Faltam dados\" não é problema: é preciso ter 2 meses fechados com entradas e saídas.", "As faixas dos pilares são do site, não são norma oficial."] },
    { title: "Próximos 12 meses e o \"E se?\"", steps: [
      "O gráfico mostra quanto deve sobrar nas contas no fim de cada mês. Barra vermelha: o mês fecha no negativo.",
      "Toque num mês para ver a conta: entradas, contas fixas, parcelas, faturas e o dia a dia (média dos 3 últimos meses).",
      "\"E se eu gastar menos?\" e \"E uma parcela nova?\" simulam a mudança. O traço claro é a previsão sem a simulação, e nada é gravado.",
    ], tips: ["É uma estimativa. Se aparecer o aviso amarelo, as entradas cadastradas estão acima do que entrou de verdade: confira as entradas fixas."] },
    { title: "Deixar o plano do meu jeito", steps: [
      "Em Meu plano, abra \"Do meu jeito\".",
      "Meses de reserva: 3, 6, 9, 12 ou outro número. Depende da pessoa: renda que varia costuma pedir mais meses.",
      "Quanto quero que sobre por mês, qual dívida vem primeiro (maior juro, menor saldo ou maior parcela) e a folga que fica na conta.",
    ], tips: ["A meta da reserva é a mesma da Alocação alvo: mudou numa tela, muda na outra."] },
    { title: "Vale-alimentação e gastos que foram só uma vez", steps: [
      "Vale: na entrada fixa, marque \"Só compra comida\". Se ele cai numa conta própria, marque também na conta \"É vale-alimentação ou refeição\". Assim ele não conta para pagar contas.",
      "Gasto fora do comum (conserto, viagem): toque no lançamento e marque \"Foi só uma vez\". Ele continua no mês, mas sai das médias e da previsão.",
      "Meu plano também pergunta sozinho, em \"Arrumar os dados\": responda com um toque.",
    ] },
    { title: "Ver o fechamento do mês", steps: [
      "Nos primeiros dias do mês, o Início mostra \"Novembro fechou\". Em Meu plano, o botão \"Fechamento\" fica sempre no topo.",
      "Mostra quanto sobrou, o que subiu e caiu contra a sua média, o que mudou no patrimônio e quanto sobrou mês a mês.",
      "Use as setas para ver os meses anteriores.",
    ] },
    { title: "Seguir (ou mudar) o passo a passo", steps: [
      "A ordem sugerida é: pôr as contas em dia, a dívida mais cara, a reserva, as metas e investir na sua alocação.",
      "Cada passo mostra o mês previsto e quanto vai por mês. \"Não cabe\" quer dizer que a meta passa do prazo.",
      "Toque em \"mudar a ordem\" para subir, descer ou pular um passo. \"Voltar à ordem sugerida\" desfaz.",
    ], tips: ["Informe os juros dos empréstimos para o site saber qual é o mais caro.", "É organização dos seus próprios números, não recomendação de investimento."] },
  ] },
  { group: "Início e avisos", items: [
    { title: "Ler o Início", steps: [
      "Patrimônio líquido: tudo o que você tem, mais o que te devem, menos as dívidas. O \"i\" mostra a conta linha a linha.",
      "\"Sua situação\": os 5 pilares e o que corrigir primeiro. Toque para abrir Meu plano, com a conta de cada pilar e todos os problemas.",
      "\"Para hoje\": só o que tem data (o que vence, o que venceu e o que deveria ter caído). Toque para abrir.",
      "O X esconde um aviso até o mês seguinte.",
    ] },
  ] },
  { group: "Cripto", items: [
    { title: "Acompanhar a carteira cripto", steps: [
      "Em Mais → Cripto, toque na engrenagem e cole o endereço público da carteira.",
      "Toque em \"Atualizar\" para ler os saldos.",
      "Em Carteira → Meus tokens, informe o preço médio para ver lucro e prejuízo.",
    ], tips: ["É só leitura: o site nunca pede frase secreta nem chave privada, e não movimenta nada."] },
    { title: "Robô: estudo da regra", robo: true, steps: [
      "Em Mais → Cripto → Robô e tokens, cada moeda aparece em relação à regra dela (média longa + HMA; o BTC usa 150 e 100, ETH e SOL têm valores ajustados), com o comportamento da regra no passado.",
      "É estudo educacional: não é recomendação de compra ou venda.",
    ] },
    { title: "Robô e tokens, Operações manuais", owner: true, steps: [
      "Robô e tokens → Swing: no topo, o que fazer hoje. Toque numa moeda para abrir o gráfico, a sua posição e os sinais anteriores. Em Resultado, alterne entre a simulação da regra e o seu resultado comparado com ela.",
      "A aba Tokens tem as fichas: oferta, valor de mercado, receita e alertas.",
      "Na aba Swing ficam os sinais de sempre. Na aba Day trade, uma regra de um dia só roda no papel, sem dinheiro: entra às 7h quando a moeda subiu mais que o normal de um dia inteiro e sai às 21h. Na aba 4 horas, outra regra roda no papel: compra quando o preço rompe para cima numa tendência de alta e sai quando perde a média de 5 dias. Cada placar junta 20 operações antes de qualquer decisão.",
      "Operações manuais: registre compras e vendas feitas fora das carteiras; elas entram em \"Meu resultado\", no Swing.",
    ] },
  ] },
  { group: "Sua conta", items: [
    { title: "Esconder a parte de cripto", member: true, steps: [
      "Não usa criptomoedas? Em \"Minha conta\" (botão com a sua inicial, no topo), desligue \"Uso criptomoedas\".",
      "O site esconde a carteira, as cotações, as categorias de compra e venda de cripto e esta parte da Ajuda. Dá para ligar de novo quando quiser.",
    ] },
    { title: "Exportar meus dados (backup)", steps: [
      "Em Patrimônio → Resumo, no fim da página (\"Seus dados\"), ou em \"Minha conta\" (membros).",
      "\"Exportar tudo\" baixa um arquivo com tudo o que você lançou: guarde como backup.",
      "\"Lançamentos em planilha\" baixa um CSV que abre em qualquer planilha.",
    ], tips: ["O arquivo inclui os endereços públicos das carteiras: guarde num lugar seu e não compartilhe."] },
    { title: "Pedir ajuda (modo suporte) e privacidade", steps: [
      "Em \"Minha conta\" (no botão com a sua inicial, no topo), toque em \"Permitir suporte por 24 horas\" para o SeuBitico ver seus dados, sem poder alterar.",
      "Você pode tocar em \"Encerrar agora\" quando quiser; depois de 24 horas o acesso fecha sozinho.",
      "\"Apagar meus dados\" remove tudo o que você lançou no site.",
    ] },
    { title: "Sua assinatura", member: true, steps: [
      "Em \"Minha conta\" aparece até quando a sua assinatura está paga.",
      "Uma semana antes de vencer, um aviso aparece no topo do site.",
      "Para renovar, fale com o SeuBitico: seus dados continuam guardados.",
    ] },
    { title: "Liberar membros e dar suporte", owner: true, steps: [
      "Em \"Membros\" (no botão com a sua inicial, no topo), digite o e-mail Google do membro, escolha a data de vencimento e toque em \"Liberar acesso\".",
      "Membros veem finanças e a própria carteira cripto; o Robô e as fichas dos tokens são só seus.",
      "A lista mostra primeiro os atrasados e os que vencem em até 7 dias. O vencimento é só um lembrete: ninguém é bloqueado sozinho.",
      "Quando o membro pagar, toque em \"+1 mês\" ou ajuste a data. Quem não pagou, toque em \"remover\".",
      "Quando o membro permitir o suporte, aparece \"Ver conta (suporte)\" ao lado do e-mail dele: abre a conta em modo leitura.",
    ] },
  ] },
];

// busca sem acento e sem maiuscula
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function Manual({ member, robo = true, crypto = true }: { member: boolean; robo?: boolean; crypto?: boolean }) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => TOPICS.map((g) => ({ ...g, items: g.items.filter((t) => (!t.owner || !member) && (!t.member || member) && (!t.robo || robo)) })).filter((g) => g.items.length && (crypto || g.group !== "Cripto")), [member, robo, crypto]);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const hit = (t: Topic) => { const txt = norm([t.title, ...t.steps, ...(t.tips ?? [])].join(" ")); return words.every((w) => txt.includes(w)); };
  const found = words.length ? groups.map((g) => ({ ...g, items: g.items.filter(hit) })).filter((g) => g.items.length) : groups;
  const n = found.reduce((t, g) => t + g.items.length, 0);
  return (
    <div className="help">
      <h1 className="help-title">Ajuda</h1>
      <label className="ui-search help-search">
        <Search size={18} aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="O que você quer fazer? Ex.: pagar fatura" aria-label="Buscar na ajuda" />
        {q && <button type="button" aria-label="Limpar a busca" onClick={() => setQ("")}><X size={16} aria-hidden="true" /></button>}
      </label>

      {!words.length && (
        <Fold title="Comece por aqui" meta="uns 20 minutos" defaultOpen>
          <Card><ol className="manual-steps">{START.map((s) => <li key={s}>{s}</li>)}</ol></Card>
        </Fold>
      )}
      {words.length > 0 && <p className="mes-line">{n ? `${n} ${n > 1 ? "tópicos" : "tópico"}` : "Nada encontrado"}</p>}
      {words.length > 0 && !n && <Card><EmptyState title="Não achei esse assunto" text="Tente outra palavra (ex.: cartão, extrato, saldo, meta)." /></Card>}

      {found.map((g) => (
        <section className="ui-section" key={g.group}>
          <div className="ui-section-head"><h2>{g.group}</h2></div>
          <div className="ui-list help-list">
            {g.items.map((t) => (
              <details className="help-topic" key={t.title} open={words.length > 0 && n <= 3}>
                <summary>{t.title}</summary>
                <ol className="manual-steps">{t.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                {t.tips?.map((x) => <p className="help-tip" key={x}>Dica: {x}</p>)}
              </details>
            ))}
          </div>
        </section>
      ))}
      <p className="mes-line">Ferramenta educacional de organização: nada aqui é recomendação de investimento.</p>
    </div>
  );
}
