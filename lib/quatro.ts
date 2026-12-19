// Estrategia de 4 horas NO PAPEL: rompimento a favor da tendencia. So o dono ve; nada e comprado.
//   Entrada : a vela de 4h fecha acima da media de 30 velas (5 dias) + 1 desvio E acima da media de 300 velas (50 dias). So compra
//   Saida   : a vela de 4h fecha abaixo da media de 30
//   Tamanho : min(1, 80% / oscilacao anual dos ultimos 30 dias), travado na entrada; 1/3 do capital por moeda, sem alavancagem
// A regra foi congelada antes do 1o dia do teste: mudar um valor daqui invalida o placar (comece outro, com outra data).
import type { Kline } from "./strategy";

export const H4 = 4 * 3_600_000;
export const REGRA_4H = { curta: 30, longa: 300, desvios: 1, oscilacao: 180, alvo: 0.8, custo: 0.0005, desde: Date.UTC(2026, 11, 20), meta: 20, moedas: 3 } as const;
// Resultado desta mesma regra na prova final, de 07/2024 a 12/2026 (docs/backtest-quatro-horas.md)
export const TESTES_4H = { ops: 212, acerto: 0.33, media: 0.0088, pior: -0.086, porMes: 7 } as const;

export type Op4h = {
  symbol: string; t: number; // hora em que a vela da entrada fechou
  entrada: number; mao: number; // fracao usada da parte da moeda (0 a 1)
  fim: number | null; saida: number | null; ret: number | null; // ret ja com custo, sobre o valor comprado
};
export type Agora4h = { symbol: string; t: number; preco: number; media: number; gatilho: number; longa: number; estado: "comprado" | "fora" };
export type QuatroDoc = { at: number; ops: Op4h[]; agora: Agora4h[] };

const media = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const desvio = (x: number[]) => { const m = media(x); return Math.sqrt(media(x.map((v) => (v - m) ** 2))); };

// velas = candles de 4 horas em ordem; o ultimo pode estar aberto (nao decide nada, so informa o preco)
export function avaliar4h(symbol: string, velas: Kline[], agora: number): { ops: Op4h[]; agora: Agora4h | null } {
  const { curta, longa, desvios, oscilacao, alvo, custo } = REGRA_4H;
  const k = velas.filter((v) => v[0] + H4 <= agora), c = k.map((v) => v[4]);
  const ops: Op4h[] = [];
  let op: Op4h | null = null, ult: Agora4h | null = null;
  let conhecido = false; // ate o 1o fechamento abaixo da media nao se sabe se ja havia compra aberta antes destas velas
  for (let i = longa - 1; i < c.length; i++) {
    const w = c.slice(i - curta + 1, i + 1), m = media(w), gatilho = m + desvios * desvio(w), ml = media(c.slice(i - longa + 1, i + 1)), t = k[i][0] + H4;
    if (c[i] < m) {
      conhecido = true;
      if (op) { op.fim = t; op.saida = c[i]; op.ret = c[i] / op.entrada - 1 - 2 * custo; op = null; }
    } else if (conhecido && !op && c[i] > gatilho && c[i] > ml) {
      const r = c.slice(i - oscilacao, i + 1).map((v, j, a) => (j ? Math.log(v / a[j - 1]) : 0)).slice(1);
      const osc = desvio(r) * Math.sqrt(365 * 6);
      op = { symbol, t, entrada: c[i], mao: osc > 0 ? Math.min(1, alvo / osc) : 1, fim: null, saida: null, ret: null };
      ops.push(op);
    }
    ult = { symbol, t, preco: c[i], media: m, gatilho, longa: ml, estado: op ? "comprado" : "fora" };
  }
  if (ult && velas.length) ult.preco = velas[velas.length - 1][4];
  return { ops, agora: ult };
}

// Operacao fechada nunca e refeita: o que ja foi gravado vale. So entra compra feita do inicio do teste em diante
export function juntar4h(antes: Op4h[], novas: Op4h[]): Op4h[] {
  const m = new Map<string, Op4h>(), id = (o: Op4h) => `${o.t}_${o.symbol}`;
  for (const o of novas) if (o.t >= REGRA_4H.desde) m.set(id(o), o);
  for (const o of antes) if (o.ret !== null || !m.has(id(o))) m.set(id(o), o);
  return [...m.values()].sort((a, b) => b.t - a.t || a.symbol.localeCompare(b.symbol));
}

export type Placar4h = { n: number; abertas: number; acerto: number; media: number; pior: number; melhor: number; total: number; queda: number };
// Cada moeda tem 1/3 do capital e so reinveste o proprio resultado. Conta as operacoes fechadas, na ordem das saidas
export function placar4h(ops: Op4h[]): Placar4h {
  const f = ops.filter((o) => o.ret !== null).sort((a, b) => (a.fim as number) - (b.fim as number)), r = f.map((o) => o.ret as number);
  const parte = new Map<string, number>();
  let eq = 1, pico = 1, queda = 0;
  for (const o of f) {
    const p = parte.get(o.symbol) ?? 1 / REGRA_4H.moedas, g = p * o.mao * (o.ret as number);
    parte.set(o.symbol, p + g); eq += g; pico = Math.max(pico, eq); queda = Math.min(queda, eq / pico - 1);
  }
  return {
    n: r.length, abertas: ops.length - r.length, acerto: r.length ? r.filter((x) => x > 0).length / r.length : 0,
    media: r.length ? media(r) : 0, pior: r.length ? Math.min(...r) : 0, melhor: r.length ? Math.max(...r) : 0, total: eq - 1, queda,
  };
}
