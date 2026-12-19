import type { WalletDoc, WalletHistoryDoc, WalletItem } from "./types";

export type ClassTotals = Record<WalletItem["cls"], number>;

// Patrimonio por classe (soma 100%: a margem da Lighter conta como dolar) e exposicao dos perpetuos por moeda
export function walletTotals(w: WalletDoc) {
  const byClass: ClassTotals = { stable: 0, BTC: 0, ETH: 0, SOL: 0, outro: 0 };
  for (const i of w.items) byClass[i.cls] += i.value;
  if (w.lighter) byClass.stable += w.lighter.value;
  const perpExpo: Record<string, number> = {};
  for (const p of w.lighter?.perps ?? []) perpExpo[p.symbol] = (perpExpo[p.symbol] ?? 0) + (p.side === "long" ? 1 : -1) * p.notional;
  return { byClass, perpExpo };
}

// Retrato do dia: total, classes e a quantidade de cada token (divida com sinal negativo). Com a quantidade da para separar
// o que foi preco do que foi dinheiro que entrou ou saiu. A Lighter entra como dolar, com as posicoes a parte
export function retrato(w: WalletDoc): WalletHistoryDoc {
  const r = (v: number, n: number) => Math.round(v * 10 ** n) / 10 ** n;
  const q: Record<string, [number, number]> = {}, perp: Record<string, [number, number]> = {}, byApp: Record<string, number> = {};
  for (const i of w.items) {
    byApp[i.app] = r((byApp[i.app] ?? 0) + i.value, 2);
    const k = i.symbol || "?", a = q[k] ?? [0, 0];
    q[k] = [a[0] + (i.value < 0 ? -i.qty : i.qty), a[1] + i.value];
  }
  for (const k of Object.keys(q)) if (Math.abs(q[k][1]) < 0.5) delete q[k]; else q[k] = [Number(q[k][0].toPrecision(9)), r(q[k][1], 2)];
  if (w.lighter) {
    byApp.Lighter = r(w.lighter.value, 2);
    q.Lighter = [byApp.Lighter, byApp.Lighter];
    for (const p of w.lighter.perps) if (p.size) perp[p.symbol] = [(perp[p.symbol]?.[0] ?? 0) + (p.side === "long" ? 1 : -1) * p.size, p.notional / p.size];
  }
  return { t: w.at, total: w.total, byClass: walletTotals(w).byClass, addr: w.address, byApp, q, perp };
}
