# Robô de Sinais (BTC/ETH/SOL, diário)

Painel web que calcula todo dia o sinal da estratégia diária, a mesma do `btc_swing_sma_vol.pine` e do `robo_sinais.py`:

- **Compra:** o fechamento diário fica acima de SMA × (1 + folga) e a HMA está subindo.
- **Saída:** o fechamento fica abaixo de SMA × (1 − folga) **ou** a HMA vira para baixo.
- **Valores de cada moeda** (desde 03/12/2026, `PARAMS_MOEDA` em `lib/strategy.ts`):

  | Moeda | SMA | Folga | HMA |
  |---|---|---|---|
  | BTC | 150 | 2% | 100 |
  | ETH | 200 | 1% | 100 |
  | SOL | 180 | 1% | 70 |

  Até 02/12/2026 as três usavam 150 / 2% / 100. Como ETH e SOL foram escolhidas, e o backtest refeito, estão em [`docs/backtest-robo.md`](docs/backtest-robo.md).
- **Tamanho:** 1x × min(1, 80% ÷ volatilidade de 30 dias). Só rebalanceia se a diferença passar de 25%.

**Day trade no papel** (aba Day trade, só do dono): regra de um dia em teste desde 20/12/2026, sem dinheiro. Está em [`lib/daytrade.ts`](lib/daytrade.ts), e o estudo em [`docs/backtest-daytrade.md`](docs/backtest-daytrade.md).
O placar fica em `daytrade/main` e é refeito pelos candles de 1 hora. O cron da Vercel das 10:05 UTC (7h) cuida da entrada e o das 00:10 UTC, da saída.

**4 horas no papel** (aba 4 horas, só do dono): rompimento a favor da tendência em teste desde 20/12/2026, sem dinheiro. Está em [`lib/quatro.ts`](lib/quatro.ts), e o estudo em [`docs/backtest-quatro-horas.md`](docs/backtest-quatro-horas.md).
O placar fica em `daytrade/quatro` e é refeito pelos candles de 4 horas a cada execução.

**Não opera nada.** Ele não tem chave de corretora, só mostra o que fazer, e você executa manualmente.

## Como funciona

```
Vercel Cron (todo dia, logo depois das 00:00 UTC = 21:00 Brasília)
  └─ /api/cron: busca os candles diários públicos (Binance), calcula o sinal
       ├─ grava no Firestore: latest/{ativo}, history/{ativo}_{data}
       └─ (opcional) avisa no Telegram se houver COMPRAR/VENDER/REBALANCEAR
Painel (Next.js na Vercel) com login Google
  ├─ cartões por ativo: ação sugerida, gráfico, SMA, HMA, volatilidade, exposição alvo
  ├─ "Registrar operação": anota a compra/venda que você fez e atualiza a posição
  ├─ "Configuração": capital, pesos (BTC 34%, ETH 33%, SOL 33%), posição, reentrada no repique
  └─ "Recalcular agora": roda o cálculo na hora
```

A ação mostrada no painel compara a exposição alvo com a **posição registrada**. Por isso, registre cada operação.

## Passo a passo (uma vez só)

### 1. Firebase
1. Em [console.firebase.google.com](https://console.firebase.google.com), crie um projeto. O Google Analytics não é necessário.
2. Vá em **Build → Firestore Database → Criar banco de dados**, no modo de produção, na região `southamerica-east1`.
3. Vá em **Firestore → Regras** e cole o conteúdo de [`firestore.rules`](firestore.rules), **trocando `SEU_EMAIL@gmail.com` pelo seu e-mail**. Depois clique em Publicar.
4. Vá em **Build → Authentication → Começar → Google** e ative.
5. Em **Configurações do projeto → Seus apps → Web (`</>`)**, registre o app. Anote `apiKey`, `authDomain`, `projectId` e `appId`.
6. Em **Configurações do projeto → Contas de serviço → Gerar nova chave privada**, baixe o JSON. **É secreto: não suba para o GitHub.**

### 2. Telegram (opcional)
1. No Telegram, fale com o **@BotFather**, digite `/newbot` e guarde o token.
2. Mande qualquer mensagem para o seu bot e depois fale com o **@userinfobot** para descobrir o seu chat id.

### 3. Vercel
1. Em [vercel.com](https://vercel.com), clique em **Add New → Project** e importe o repositório `RoboTrader`.
2. Em **Environment Variables**, cadastre as variáveis do [`.env.example`](.env.example):

| Variável | Valor |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` / `_AUTH_DOMAIN` / `_PROJECT_ID` / `_APP_ID` | Valores do passo 1.5 |
| `FIREBASE_SERVICE_ACCOUNT` | O JSON do passo 1.6 inteiro, colado como está |
| `ALLOWED_EMAIL` | Seu e-mail do Google |
| `CRON_SECRET` | Um texto aleatório longo (por exemplo, gerado num gerenciador de senhas) |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Opcional (passo 2) |

3. Clique em **Deploy**.
4. Volte ao Firebase, em **Authentication → Configurações → Domínios autorizados**, e adicione o domínio da Vercel (`seu-projeto.vercel.app`).
5. Abra o site, entre com o Google, clique em **Recalcular agora** e ajuste capital e posição em **Configuração**.

### 4. Recálculo a cada 15 minutos (GitHub Actions)
No plano gratuito, a Vercel só permite um cron por dia. O recálculo frequente vem do workflow
[`.github/workflows/recalcular.yml`](.github/workflows/recalcular.yml), que chama `/api/cron` a cada 15 minutos.
No GitHub, vá em **Settings → Secrets and variables → Actions → New repository secret** e crie:
- `SITE_URL`: o endereço do site, sem barra no final (ex.: `https://robotrader.vercel.app`)
- `CRON_SECRET`: o mesmo valor cadastrado na Vercel

Depois, em **Actions → Recalcular sinais → Run workflow**, rode uma vez para testar.

O que cada execução faz:
- Recalcula o **sinal oficial** (candles fechados). Ele só muda depois das 21:00 de Brasília ou quando você registra uma operação.
- Calcula a **prévia**: o candle de hoje, ainda aberto, como se fechasse agora. É um alerta antecipado, e o sinal só vale no fechamento.
- Avisa no Telegram **uma vez por candle**, nunca a cada 15 minutos. Com `TELEGRAM_PREVIEW_ALERTS=1`, também avisa (uma vez por dia) quando a prévia mudaria a ação.
- Segurança: exige o `CRON_SECRET`, comparado em tempo constante. Chamadas com menos de 5 minutos de intervalo são ignoradas. O workflow não tem permissão nenhuma no repositório (`permissions: {}`).

O GitHub pode atrasar execuções agendadas em alguns minutos e desativa agendamentos em repositórios sem commits há 60 dias. Se isso acontecer, reative em **Actions**.

O cron (`vercel.json`) roda uma vez por dia e fica de reserva. No plano gratuito, a Vercel pode executá-lo em qualquer momento dentro da hora agendada (00:10–00:59 UTC).

## Membros (assinatura manual)

- No site, o botão **Membros** (só o dono) libera o e-mail Google de quem pagou, com a **data de vencimento** (padrão: daqui a 1 mês).
- O vencimento é **só um lembrete**: ninguém é bloqueado sozinho. A lista mostra primeiro os atrasados (vermelho) e os que vencem em até 7 dias (amarelo).
  Quando o membro pagar, clique em **+1 mês**; quem não pagou, clique em **remover** (os dados dele continuam guardados).
- O membro vê um aviso no topo do site uma semana antes de vencer, e a data em **Minha conta**.
- Membros veem finanças e a própria carteira cripto. **O Robô e as fichas dos tokens são só do dono.**
- Ao atualizar o [`firestore.rules`](firestore.rules), cole o arquivo de novo em **Firestore → Regras** e clique em Publicar.

## Desenvolvimento local

```bash
npm install
cp .env.example .env.local   # preencha os valores
npm run dev
```

## Validação

A lógica em [`lib/strategy.ts`](lib/strategy.ts) foi comparada dia a dia com o `robo_sinais.py`, em BTC e ETH desde 2017 (3.363 dias). Os sinais deram iguais em todos os dias, com diferença de exposição de ~1e-16. O robô Python, por sua vez, confere com o backtest da estratégia.

---
Ferramenta educacional. **Não é recomendação de investimento.**

## Crescimento

Aba em Patrimônio → Crescimento. As contas estão em [`lib/crescimento.ts`](lib/crescimento.ts) e partem das fotos diárias do patrimônio (`patrimonio_history`), sem imóveis e veículos:

- **De onde veio a mudança:** por investimento, rendeu = valor no fim − valor no começo − aportes + retiradas, mais juros e proventos lançados em Rendimentos (aluguel não). Ações, FIIs e Tesouro usam quantidade e preço de cada foto (`itens`); a carteira usa a quantidade de cada token em `wallet_history` (`q`), em dólar, com a variação do câmbio à parte; o cofrinho usa os lançamentos ligados e as conferências. Movimento da carteira sem explicação vira pergunta (`movCarteira` em `config/main`) e, sem resposta, fica como "a confirmar". Fotos antigas, sem quantidades, usam um limite diário e aparecem como aproximadas. Guardou = o resto.
- **Está valendo a pena?** Rendimento dos investimentos contra IPCA (série 433) e CDI (série 12) do mesmo período, com 30 dias ou mais de histórico.
- **Onde você chega:** 2%, 4% e 6% ao ano acima da inflação, em dinheiro de hoje.
- **Robôs contra o CDI** (só o dono): resultado em reais, com a variação do dólar (série 1).

## Ações perenes (só o dono)

Bloco em Patrimônio → Investimentos → Estratégia com um filtro de regra fixa (pouca oscilação e proventos constantes): quanto cada ação pagou, o motivo de cada corte e o teste contra CDI e Ibovespa.

A lista é gerada toda semana pelo GitHub Actions (`.github/workflows/acoes-perenes.yml`) com os scripts abaixo e enviada para `/api/perenes` com o mesmo `CRON_SECRET` do recálculo.
Ela fica só em `config/perenes`, no banco do dono: não entra no repositório, no log nem no cache, que são públicos. É o resultado de um filtro, não recomendação.

```
python scripts/perenes_dados.py PASTA --novo   # baixa B3 e CVM (~1 GB na primeira vez)
python scripts/perenes.py PASTA SAIDA.json     # aplica o filtro, refaz o teste e gera a lista
```
