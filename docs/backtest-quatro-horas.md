# Estratégia de 4 horas: estudo e teste no papel (19/12/2026)

Candles da Binance (à vista) de BTC, ETH e SOL (SOL desde 08/2020), agrupados em velas de 4 horas. Custo de 0,05% por lado, sem funding.
Um terço do capital por moeda, sem alavancagem. Backtest não garante o futuro.

## Como foi escolhida
401 regras de 12 tipos (canal, médias, momento, supertrend, bandas, MACD, aperto, compra na queda, HMA). Busca em 09/2019–2022, seleção em
2023–06/2024 e prova final de 07/2024 até hoje, calculada só depois de travar a escolha. Venceu a família com a melhor mediana no pior dos
dois primeiros períodos; dentro dela, a versão com a melhor média junto das vizinhas. Vender na queda e comprar repique ficaram atrás.

## A regra (`lib/quatro.ts`)
Compra se a vela fecha acima da média de 30 + 1 desvio e acima da média de 300. Sai se fecha abaixo da média de 30.
Tamanho: min(1, 80% / oscilação anual de 30 dias), travado na entrada.

| | Busca | Seleção | Prova final |
|---|---|---|---|
| **4 horas** | +62%/ano, −19% | +103%/ano, −13% | **+24%/ano, −16%** |
| Swing atual | +85%/ano, −18% | +99%/ano, −18% | +14%/ano, −18% |
| Metade em cada | +74%/ano, −18% | +103%/ano, −15% | +19%/ano, −16% |
| Comprar e segurar | +71%/ano, −85% | +229%/ano, −28% | −21%/ano, −71% |

## Resistência, na prova final
- As 16 versões da mesma família lucraram.
- Velas começando 1, 2 ou 3 horas depois: +23%, +18% e +14% ao ano, com quedas de −16%, −24% e −24%.
- Custo de 0,1% por lado: +20%; de 0,2%: +14%. Funding de 10% ao ano: +21%.
- Entrar e sair com 4 horas de atraso: +17% ao ano, queda de −24%.
- Sorteio em blocos de 30 dias: rende mais que o swing em 77% das vezes; chance de não lucrar, 8%.
- A conta foi refeita por um segundo código, vela a vela, com o mesmo resultado.

## Limites
- 212 operações na prova, com 33% de acerto. Sem as 5 melhores de cada moeda, a média por operação fica negativa.
- Em outras 58 moedas, só 53% lucraram na prova (mediana de +3% ao ano). Fica em BTC, ETH e SOL.
- A prova não foi totalmente cega: estudos anteriores já mostravam que seguir a tendência foi bem nesse período.

## Teste no papel
Começa em 20/12/2026, com a regra congelada, e vai até 20 operações. Mudar um valor da regra encerra o teste e começa outro.
