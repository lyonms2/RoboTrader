# Day trade: estudo e teste no papel (19/12/2026)

Candles de 1 hora da Binance (à vista) de 01/2019 a 19/12/2026 (SOL desde 08/2020). "Antes" vai até 30/06/2024; "recente", de 01/07/2024 em diante.
Custo de 0,05% por lado, sem funding. O dia vai de 00:00 a 00:00 UTC (21h às 21h). Backtest não garante o futuro.

## 160 regras curtas, variações com lucro no período recente
Rompimento da abertura 0 de 16 · comprar a queda 0 de 12 · cruzamento de médias 5 de 12 · **seguir a força do dia 28 de 48**.
Uma versão mais rápida da regra do swing (segura por dias) também foi testada: não superou a atual e caiu mais.

## A regra escolhida (`lib/daytrade.ts`)
Às 10:00 UTC, compra se o retorno desde a abertura passa da oscilação diária normal (30 dias). Sai no fechamento do dia. Stop de emergência de 10%.

| Só compra | Operações | Acerto | Média | Pior |
|---|---|---|---|---|
| Antes, sem stop | 272 | 61% | +0,97% | −12,2% |
| Recente, sem stop | 91 | 64% | +1,01% | −7,0% |
| Antes, stop de 10% | 272 | 60% | +0,73% | −10,1% |
| Recente, stop de 10% | 91 | 64% | +0,96% | −10,1% |

- **Venda na queda:** perdeu nos dois períodos (−0,09% e −0,14% por operação). Ficou de fora.
- **Stops curtos** (1% a 5%) pioraram os dois períodos. O de 10% é só proteção.
- **Memes** (DOGE, PEPE, SHIB, FLOKI, BONK, WIF) com a mesma regra: média recente de +0,06% por operação. Ficaram de fora.

## Limites
- A regra foi escolhida já vendo o período recente: o resultado real tende a ser pior.
- O ganho vem de poucos dias. Sem as 5 melhores operações de cada moeda, a média recente de BTC e SOL fica perto de zero.
- São 91 operações em 61 dias distintos: as moedas dão sinal juntas.

## Teste no papel
Começa em 20/12/2026, com a regra congelada, e vai até 20 operações. Mudar um valor da regra encerra o teste e começa outro.
