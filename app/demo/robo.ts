// Robo de exemplo para a demonstracao (so em desenvolvimento): precos inventados, mas os sinais, o grafico e os
// resultados saem da regra de verdade (runStrategy / robotStats), do mesmo jeito que o job grava em latest/{moeda}.
import { curvaMoeda } from "@/lib/carteiraRobo";
import { vendaDesde, vendaExpo } from "@/lib/venda";
import { robotStats } from "@/lib/robotStats";
import { decide, paramsDe, runStrategy, signalChanges, signalEvents, type Kline } from "@/lib/strategy";
import type { AppConfig, FichaDoc, LatestDoc, TradeDoc } from "@/lib/types";

const DAY_MS = 86_400_000;
const CHART_DAYS = 240;

// passeio com tendencias alternadas, sempre igual (semente fixa)
function serie(p0: number, seed: number, dias: number, fim: number): Kline[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out: Kline[] = [];
  let px = p0;
  for (let i = 0; i < dias; i++) {
    const fase = Math.sin(i / 70 + seed) * 0.004;
    const prev = px;
    px = Math.max(p0 * 0.05, px * (1 + fase + (rnd() - 0.5) * 0.05));
    const t = fim - (dias - i) * DAY_MS;
    out.push([t, prev, Math.max(prev, px) * 1.01, Math.min(prev, px) * 0.99, px]);
  }
  return out;
}

export function demoRobo(cfg: AppConfig): { latest: LatestDoc[]; trades: TradeDoc[]; fichas: FichaDoc } {
  const hoje = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const base: Record<string, [number, number]> = { BTCUSDT: [30000, 7], ETHUSDT: [1800, 23], SOLUSDT: [40, 51] };
  const trades: TradeDoc[] = [];
  const latest = Object.entries(base).map(([symbol, [p0, seed]]) => {
    const closed = serie(p0, seed, 900, hoje);
    const params = paramsDe(symbol, cfg.reentry);
    const states = runStrategy(closed, params);
    const s = states[states.length - 1];
    const capital = cfg.capitalUsdt * (cfg.weights[symbol] ?? 0);
    const pos = cfg.positions[symbol] ?? 0;
    const open: Kline = [hoje, s.close, s.close * 1.02, s.close * 0.97, s.close * (seed % 2 ? 0.985 : 1.01)];
    const pStates = runStrategy([...closed, open], params);
    const ps = pStates[pStates.length - 1];
    const events = signalEvents(states);
    // operacoes de exemplo: segue a maioria dos sinais dos ultimos 240 dias, com atraso e preco um pouco diferentes
    const corte = hoje - CHART_DAYS * DAY_MS;
    events.filter((e) => e.t >= corte && (e.kind === "entrada" || e.kind === "saida")).forEach((e, k) => {
      if (k % 4 === 3) return; // um sinal ignorado
      const atraso = k % 3;
      trades.push({ symbol, side: e.kind === "entrada" ? "compra" : "venda", qty: +(capital / e.price).toFixed(4), price: e.price * (1 + (e.kind === "entrada" ? 0.012 : -0.008) * atraso), t: e.t + (1 + atraso) * DAY_MS + 3600_000 });
    });
    const tail = states.slice(-CHART_DAYS);
    const venda = vendaExpo(closed, symbol);
    const doc: LatestDoc = {
      symbol, state: s, decision: decide(s, capital, pos, params), changes: signalChanges(states), events,
      stats: robotStats(closed, states),
      chart: { t: tail.map((x) => x.t), close: tail.map((x) => x.close), sma: tail.map((x) => x.sma), hma: tail.map((x) => x.hma), on: tail.map((x) => x.expo > 0), expo: tail.map((x) => x.expo) },
      preview: { state: ps, decision: decide(ps, capital, pos, params) },
      curva: curvaMoeda(closed, states, 7, venda),
      venda: { expo: venda.slice(-CHART_DAYS), hoje: venda[venda.length - 1] ?? 0, desde: vendaDesde(closed, venda, hoje - 60 * DAY_MS) },
      updatedAt: Date.now(),
    };
    return doc;
  });
  const sit = (code: "manter" | "fora" | "entrada_metade", label: string, detail: string) => ({ code, label, detail });
  const fichas: FichaDoc = {
    at: Date.now(), missing: [], errors: [],
    items: [
      { id: "aave", symbol: "AAVE", name: "Aave", image: "", price: 180, rank: 40, mcap: 2.7e9, fdv: 2.9e9, circPct: 0.93, volume: 2e8, change30d: 8, athDrop: -72, revenue30d: 9e6, revenuePrev30d: 8e6, pf: 25, kind: "token", alerts: [], situacao: sit("manter", "Manter", "acima da máxima de 55 dias"), held: 0, target: 40, action: null },
      { id: "uniswap", symbol: "UNI", name: "Uniswap", image: "", price: 7, rank: 30, mcap: 4.2e9, fdv: 7e9, circPct: 0.6, volume: 1.5e8, change30d: -12, athDrop: -84, revenue30d: 1e6, revenuePrev30d: 2e6, pf: 350, kind: "token", alerts: [{ level: "warn", text: "Receita caiu pela metade no mês", use: ["saida"] }, { level: "info", text: "40% da oferta ainda por liberar" }], situacao: sit("fora", "Fora", "abaixo da mínima de 20 dias"), held: 35, target: null, action: "vender tudo (~$35)" },
      { id: "chainlink", symbol: "LINK", name: "Chainlink", image: "", price: 14, rank: 15, mcap: 8.5e9, fdv: 1.4e10, circPct: 0.6, volume: 3e8, change30d: 3, athDrop: -73, revenue30d: null, revenuePrev30d: null, pf: null, kind: "token", alerts: [{ level: "warn", text: "FDV 1,6x o valor de mercado", use: ["entrada"] }], situacao: sit("entrada_metade", "Com metade", "rompeu a máxima de 55 dias, com alerta de entrada"), held: 120, target: 40, action: "comprar ~$20" },
    ],
  };
  return { latest, trades, fichas };
}
