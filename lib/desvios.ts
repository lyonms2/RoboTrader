import type { SignalEvent } from "./strategy";
import type { TradeDoc } from "./types";

const DAY_MS = 86_400_000;
/** Ate quantos dias depois do sinal uma operacao ainda conta como "seguiu o sinal" */
const JANELA_DIAS = 10;

// Cada sinal do robo comparado com o que foi feito: seguiu (com atraso e diferenca de preco), nao seguiu,
// ou operacao sem sinal. Usado no "Real x estrategia" para explicar a diferenca moeda a moeda.
export type Desvio = {
  tipo: "seguiu" | "nao_seguiu" | "sem_sinal";
  lado: "compra" | "venda";
  t: number; // data do sinal (fechamento) ou da operacao sem sinal
  sinalPx: number | null;
  tradePx: number | null;
  atrasoDias: number | null;
  /** Quanto o preco foi pior (+) ou melhor (-) que o do sinal, no sentido da operacao */
  custo: number | null;
};

const ladoDo = (k: SignalEvent["kind"]): "compra" | "venda" => (k === "saida" || k === "meia" ? "venda" : "compra");

/**
 * `events`: sinais do robo (t = abertura do candle; o sinal vale no fechamento, t + 1 dia).
 * `trades`: operacoes da moeda. So entra o que aconteceu a partir de `desde`; sinais de menos de 1 dia
 * atras ainda nao contam como "nao seguiu".
 */
export function desviosDoSinal(events: SignalEvent[], trades: TradeDoc[], desde: number, agora = Date.now()): Desvio[] {
  const usados = new Set<TradeDoc>();
  const ordenadas = [...trades].sort((a, b) => a.t - b.t);
  const out: Desvio[] = [];
  for (const e of events) {
    const fecha = e.t + DAY_MS;
    if (fecha < desde) continue;
    const lado = ladoDo(e.kind);
    const tr = ordenadas.find((x) => !usados.has(x) && x.side === lado && x.t >= e.t && x.t <= fecha + JANELA_DIAS * DAY_MS);
    if (tr) {
      usados.add(tr);
      const dif = tr.price / e.price - 1;
      out.push({ tipo: "seguiu", lado, t: fecha, sinalPx: e.price, tradePx: tr.price, atrasoDias: Math.max(0, Math.floor((tr.t - fecha) / DAY_MS)), custo: lado === "compra" ? dif : -dif });
    } else if (agora - fecha > DAY_MS) {
      out.push({ tipo: "nao_seguiu", lado, t: fecha, sinalPx: e.price, tradePx: null, atrasoDias: null, custo: null });
    }
  }
  for (const tr of ordenadas) {
    if (usados.has(tr) || tr.t < desde) continue;
    out.push({ tipo: "sem_sinal", lado: tr.side, t: tr.t, sinalPx: null, tradePx: tr.price, atrasoDias: null, custo: null });
  }
  return out.sort((a, b) => b.t - a.t);
}
