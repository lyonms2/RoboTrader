import { hma, sma, volAnn, type Kline } from "./strategy";

// MODO DE TESTE (desde 05/12/2026): vender a descoberto nas quedas. So aparece para o dono e nao avisa ninguem.
// Espelho da compra: fica vendido quando o fechamento esta abaixo de SMA * (1 - folga), a HMA esta caindo e a SMA 200 caiu
// nos ultimos 20 dias (mercado de baixa). Sai acima de SMA * (1 + folga), ou quando a HMA vira para cima.
// Tamanho: meia mao x min(1, 80% / volatilidade de 30 dias). Escolhido so com o historico ate 07/2024 (docs/backtest-robo.md)
export const TESTE_VENDA_DESDE = Date.UTC(2026, 11, 5);
export type RegraVenda = { sma: number; folga: number; hma: number; mao: number };
export const REGRA_VENDA: Record<string, RegraVenda> = {
  BTCUSDT: { sma: 100, folga: 2, hma: 100, mao: 0.5 },
  ETHUSDT: { sma: 200, folga: 1, hma: 70, mao: 0.5 },
  SOLUSDT: { sma: 200, folga: 1, hma: 100, mao: 0.5 },
};
const LENTA = 200, JANELA = 20, ALVO_VOL = 0.8;

// exposicao de cada dia (0 ou negativa)
export function vendaExpo(k: Kline[], symbol: string): number[] {
  const r = REGRA_VENDA[symbol];
  if (!r) return k.map(() => 0);
  const c = k.map((x) => x[4]);
  const m = sma(c, r.sma), h = hma(c, r.hma), v = volAnn(c, 30), lenta = sma(c, LENTA);
  let st = 0;
  return c.map((px, i) => {
    const mi = m[i];
    if (mi !== null) {
      if (px < mi * (1 - r.folga / 100)) st = 1;
      else if (px > mi * (1 + r.folga / 100)) st = 0;
    }
    const caindo = h[i] !== null && i > 0 && h[i - 1] !== null && (h[i] as number) < (h[i - 1] as number);
    const baixa = lenta[i] !== null && i >= JANELA && lenta[i - JANELA] !== null && (lenta[i] as number) < (lenta[i - JANELA] as number);
    const vi = v[i];
    return st && caindo && baixa && vi ? -r.mao * Math.min(1, ALVO_VOL / vi) : 0;
  });
}

// Resultado da venda sozinha desde uma data (exposicao do dia anterior x retorno do dia, 0,1% por troca, sem funding)
export function vendaDesde(k: Kline[], expo: number[], desde = TESTE_VENDA_DESDE) {
  let eq = 1, prev = 0, dias = 0, vendido = 0;
  for (let i = 1; i < k.length; i++) {
    const e = expo[i - 1];
    if (k[i][0] < desde) { prev = e; continue; }
    eq *= 1 + e * (k[i][4] / k[i - 1][4] - 1);
    eq *= 1 - Math.abs(e - prev) * 0.001;
    prev = e;
    dias++;
    if (e < 0) vendido++;
  }
  return { ret: eq - 1, dias, vendido };
}
