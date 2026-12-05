import type { BarState, Kline } from "./strategy";

// Curva da estrategia e de "comprar e segurar", com a mesma conta do backtest (robotStats): exposicao do fechamento anterior x
// retorno do dia, 0,1% de taxa sobre a mudanca de exposicao, sem funding. Gravada de 7 em 7 dias (e o ultimo dia) em latest/{moeda}
const FEE = 0.001;
export type Curva = { t: number[]; s: number[]; h: number[]; v?: number[] }; // v = estrategia + venda nas quedas (modo de teste)

export function curvaMoeda(k: Kline[], states: BarState[], cada = 7, venda?: number[]): Curva | null {
  const first = states.findIndex((s) => s.ready);
  if (first < 0 || k.length - first < 60) return null;
  const out: Curva = { t: [k[first][0]], s: [1], h: [1], ...(venda ? { v: [1] } : {}) };
  let eq = 1, prev = 0, eqv = 1, prevv = 0;
  for (let i = first + 1; i < k.length; i++) {
    const e = states[i - 1].ready ? states[i - 1].expo : 0;
    eq *= 1 + e * (k[i][4] / k[i - 1][4] - 1);
    eq *= 1 - Math.abs(e - prev) * FEE;
    prev = e;
    if (venda) {
      const ev = e + (venda[i - 1] ?? 0);
      eqv *= 1 + ev * (k[i][4] / k[i - 1][4] - 1);
      eqv *= 1 - Math.abs(ev - prevv) * FEE;
      prevv = ev;
    }
    // mesmos dias em todas as moedas (calendario de 7 em 7 dias), para a carteira poder somar
    if (Math.floor(k[i][0] / 86_400_000) % cada === 0 || i === k.length - 1) {
      out.t.push(k[i][0]);
      out.s.push(Math.round(eq * 1e5) / 1e5);
      out.h.push(Math.round((k[i][4] / k[first][4]) * 1e5) / 1e5);
      out.v?.push(Math.round(eqv * 1e5) / 1e5);
    }
  }
  return out;
}

// Carteira com os pesos da configuracao: soma, a cada ponto, o retorno de cada moeda pelo seu peso (rebalanceada a cada ponto).
// So os dias que todas as moedas tem
export function curvaCarteira(curvas: { symbol: string; curva?: Curva | null }[], pesos: Record<string, number>) {
  const ok = curvas.filter((c) => c.curva && c.curva.t.length > 1 && (pesos[c.symbol] ?? 0) > 0);
  if (!ok.length) return null;
  const tot = ok.reduce((a, c) => a + pesos[c.symbol], 0);
  const idx = ok.map((c) => new Map(c.curva!.t.map((t, i) => [t, i])));
  const ts = ok[0].curva!.t.filter((t) => idx.every((m) => m.has(t)));
  if (ts.length < 3) return null;
  const comV = ok.every((c) => c.curva!.v?.length === c.curva!.t.length);
  const s = [1], h = [1], v = [1];
  for (let j = 1; j < ts.length; j++) {
    let rs = 0, rh = 0, rv = 0;
    ok.forEach((c, n) => {
      const a = idx[n].get(ts[j - 1])!, b = idx[n].get(ts[j])!, w = pesos[c.symbol] / tot;
      rs += w * (c.curva!.s[b] / c.curva!.s[a] - 1);
      rh += w * (c.curva!.h[b] / c.curva!.h[a] - 1);
      if (comV) rv += w * (c.curva!.v![b] / c.curva!.v![a] - 1);
    });
    s.push(s[j - 1] * (1 + rs));
    h.push(h[j - 1] * (1 + rh));
    v.push(v[j - 1] * (1 + rv));
  }
  const med = (v: number[]) => {
    let pico = v[0], mdd = 0, sem = 0, semMax = 0;
    for (let i = 0; i < v.length; i++) {
      if (v[i] >= pico) [pico, sem] = [v[i], 0];
      else sem++;
      semMax = Math.max(semMax, sem);
      mdd = Math.min(mdd, v[i] / pico - 1);
    }
    const anos = (ts[ts.length - 1] - ts[0]) / 86_400_000 / 365.25;
    return { total: v[v.length - 1] - 1, cagr: anos > 0 ? v[v.length - 1] ** (1 / anos) - 1 : 0, mdd, semRecorde: Math.round((semMax * (ts[ts.length - 1] - ts[0])) / (ts.length - 1) / 86_400_000) };
  };
  return { t: ts, s, h, estr: med(s), seg: med(h), moedas: ok.map((c) => c.symbol), ...(comV ? { v, venda: med(v) } : {}) };
}
