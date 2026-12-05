# Backtest do robô: regra por moeda (conferência de 05/12/2026)

Em 03/12/2026 o robô passou a usar valores próprios para ETH e SOL (PR #41). Esta é uma conferência independente: o mesmo
cálculo foi reescrito do zero em Python (`scripts/conferencia_robo.py`), sem usar o código do site, e os números de antes
foram reproduzidos (fora da amostra: ETH +19%/ano nas duas regras, quedas de −27% e −22%; SOL +5% e +10%, quedas de −43% e −33%).

**Como se conta:** candles diários da Binance (à vista) até 04/12/2026. A exposição do fechamento anterior vale para o dia
seguinte, com taxa de 0,1% sobre cada mudança de exposição e sem funding. "Dentro" vai até 30/06/2024 e foi o período usado
para escolher. "Fora" vai de 01/07/2024 até hoje e não foi usado na escolha. Retorno é anualizado. Backtest não garante o futuro.

## Resultado

| Moeda | Regra | Período todo | Queda máx. | Sharpe | Fora da amostra | Queda fora | Trocas fora |
|---|---|---|---|---|---|---|---|
| BTC | 150 / 2% / 100 (não mudou) | +40%/ano | −34% | 1,16 | +7%/ano | −27% | 10 |
| ETH | antiga 150 / 2% / 100 | +35%/ano | −41% | 0,91 | +19%/ano | −27% | 5 |
| ETH | **nova 200 / 1% / 100** | +43%/ano | −33% | 1,06 | +19%/ano | −22% | 5 |
| SOL | antiga 150 / 2% / 100 | +70%/ano | −55% | 1,31 | +5%/ano | −43% | 8 |
| SOL | **nova 180 / 1% / 70** | +85%/ano | −41% | 1,52 | +10%/ano | −33% | 11 |

Comprar e segurar, no mesmo período: BTC +29%/ano (queda −83%), ETH +18%/ano (−94%), SOL +57%/ano (−96%).

### Ano a ano (antiga / nova)

- **ETH:** 2018 −28% / −9% · 2019 +63% / +61% · 2020 +224% / +225% · 2021 +137% / +146% · 2022 −24% / 0% · 2023 +44% / +43% · 2024 +30% / +20% · 2025 +18% / +26% · 2026 +10% / +10%
- **SOL:** 2021 +952% / +621% · 2022 −12% / 0% · 2023 +164% / +225% · 2024 +28% / +104% · 2025 −28% / −20% · 2026 +24% / +29%

## Testes de robustez

| Teste | ETH | SOL |
|---|---|---|
| Lugar entre 150 combinações, no período de escolha | nova 3º (antiga 48º) | nova 4º (antiga 35º) |
| Lugar no período fora da amostra | nova 117º (antiga 84º) | nova 7º (antiga 27º) |
| Vizinhos da nova (um passo em cada valor) melhores que a antiga em retorno ÷ queda | 15 de 26 | 10 de 26 |
| Custo maior (0,2% de taxa + 0,3% de deslizamento) | antiga +32%/−43% · nova +39%/−34% | antiga +65%/−57% · nova +79%/−45% |
| Sorteio em blocos de 30 dias, fora da amostra: chance de a nova render mais | 42% | 60% |
| Sorteio em blocos de 30 dias, período todo | 87% | 81% |
| "Escolher todo ano com o passado e operar o ano seguinte" (2020–2026 ETH; 2023–2026 SOL) | +1.159% (antiga parada +1.326%) | +544% (antiga parada +202%) |
| O site só baixa os últimos 1.000 candles: o sinal muda? | não (0 dias diferentes em 300) | não (0 dias diferentes em 300) |

## Avaliação

- **O ganho que se repete é a queda menor, não o retorno.** Nas duas moedas a nova regra perdeu menos nos anos ruins (ETH em
  2018 e 2022; SOL em 2022 e 2025) e caiu menos fora da amostra. Em retorno, fora da amostra, o ETH empatou e o SOL melhorou um pouco.
- **A evidência é fraca.** Fora da amostra são só 5 (ETH) e 11 (SOL) trocas, e o sorteio dá chance de 42% (ETH) e 60% (SOL)
  de a nova render mais daqui para a frente: perto de cara ou coroa. O número do período todo (87% e 81%) é inflado, porque
  inclui o trecho usado para escolher entre 300 combinações.
- **ETH:** a região em volta de 200 / 1% / 100 é estável (15 de 26 vizinhos também são melhores que a antiga), então não é um pico
  isolado. Mas o ETH não ganhou em retorno fora da amostra, e em 2024 rendeu menos. Ganho só de risco.
- **SOL:** é a mudança com mais apoio. A nova também é boa fora da amostra (7º lugar), e quando se escolhe ano a ano só com o
  passado, a escolha cai sempre perto de 180 / … / 70. O histórico é curto (desde 08/2020), e a nova regra troca mais vezes
  (30 contra 19 no período todo); com custos maiores a vantagem continua.
- **BTC:** reescolher todo ano só com o passado rendeu menos que manter 150 / 2% / 100. Isso apoia não mexer no BTC e é um
  aviso contra reotimizar com frequência.
- **Não há erro de cálculo:** o motor do site e esta conferência dão os mesmos números, e os 1.000 candles que o site baixa
  bastam para as médias mais longas (SMA 200).

**Conclusão:** manter é razoável, com a expectativa certa: a nova regra tende a cair menos nos anos ruins, e não promete render
mais. Rever só quando houver pelo menos 10 trocas novas por moeda depois de 07/2024 (hoje ETH tem 5 e SOL 11), sem reotimizar a cada mês.
