// Day trade NO PAPEL: segue a forca do dia. So o dono ve; nada e comprado.
//   Dia     : comeca 00:00 UTC (21h de Brasilia). "Normal" = oscilacao diaria dos 30 dias anteriores
//   Entrada : as 10:00 UTC (7h), se a moeda subiu mais que o normal de um dia inteiro desde a abertura. So compra
//   Saida   : no fechamento do mesmo dia (21h), ou antes no stop de emergencia de 10%
// A regra foi congelada antes do 1o dia do teste: mudar um valor daqui invalida o placar (comece outro, com outra data).
import type { Kline } from "./strategy";

const H = 3_600_000, DIA = 86_400_000;
export const REGRA_DT = { hora: 10, forca: 1, janela: 30, stop: 0.1, custo: 0.0005, desde: Date.UTC(2026, 11, 20), meta: 20, moedas: 3 } as const;
// Resultado desta mesma regra nos testes, de 07/2024 a 12/2026 (docs/backtest-daytrade.md)
export const TESTES_DT = { ops: 91, acerto: 0.64, media: 0.0096, pior: -0.101, porMes: 3 } as const;

export type OpDt = {
  symbol: string; dia: number; // 00:00 UTC do dia da operacao
  forca: number; normal: number; // quanto subiu ate as 7h e o normal de um dia
  entrada: number; saida: number | null; motivo: "dia" | "stop" | null; ret: number | null; // ret ja com custo
};
export type HojeDt = { symbol: string; dia: number; forca: number; normal: number; preco: number; estado: "aguardando" | "fora" | "comprado" | "encerrado" };
export type DayTradeDoc = { at: number; ops: OpDt[]; hoje: HojeDt[] };

// Oscilacao diaria normal antes do dia: raiz da media dos quadrados dos retornos log (30 fechamentos anteriores)
export function normalDoDia(diario: Kline[], dia: number): number | null {
  const c = diario.filter((k) => k[0] < dia).slice(-(REGRA_DT.janela + 1));
  if (c.length <= REGRA_DT.janela || c[c.length - 1][0] !== dia - DIA) return null;
  let s = 0;
  for (let i = 1; i < c.length; i++) s += Math.log(c[i][4] / c[i - 1][4]) ** 2;
  const v = Math.sqrt(s / REGRA_DT.janela);
  return v > 0 ? v : null;
}

// diario = candles diarios fechados; horas = candles de 1 hora em ordem, o ultimo pode estar aberto
export function avaliarDt(symbol: string, diario: Kline[], horas: Kline[], agora: number): { ops: OpDt[]; hoje: HojeDt | null } {
  const { hora, forca: k, stop, custo } = REGRA_DT;
  const porDia = new Map<number, Kline[]>();
  for (const h of horas) { const d = Math.floor(h[0] / DIA) * DIA; porDia.set(d, [...(porDia.get(d) ?? []), h]); }
  const hojeT = Math.floor(agora / DIA) * DIA;
  const ops: OpDt[] = [];
  let hoje: HojeDt | null = null;
  for (const [dia, hs] of [...porDia].sort((a, b) => a[0] - b[0])) {
    const normal = normalDoDia(diario, dia);
    if (normal === null || hs[0][0] !== dia) continue; // sem a abertura do dia nao ha conta
    const abre = hs[0][1], ult = hs[hs.length - 1];
    const sinal = hs.find((h) => h[0] === dia + (hora - 1) * H);
    const pronto = !!sinal && agora >= dia + hora * H;
    const forca = Math.log((pronto ? sinal[4] : ult[4]) / abre);
    let op: OpDt | null = null;
    if (pronto && forca > k * normal) {
      const entrada = sinal[4], st = entrada * (1 - stop);
      op = { symbol, dia, forca: Math.exp(forca) - 1, normal, entrada, saida: null, motivo: null, ret: null };
      const bateu = hs.find((h) => h[0] >= dia + hora * H && h[3] <= st);
      const fim = hs.find((h) => h[0] === dia + 23 * H);
      if (bateu) Object.assign(op, { saida: Math.min(st, bateu[1]) * (1 - custo), motivo: "stop" });
      else if (fim && agora >= dia + DIA) Object.assign(op, { saida: fim[4], motivo: "dia" });
      if (op.saida !== null) op.ret = op.saida / entrada - 1 - 2 * custo;
      ops.push(op);
    }
    if (dia === hojeT) hoje = { symbol, dia, forca: Math.exp(forca) - 1, normal, preco: ult[4], estado: !pronto ? "aguardando" : !op ? "fora" : op.saida === null ? "comprado" : "encerrado" };
  }
  return { ops, hoje };
}

// Operacao fechada nunca e refeita: o que ja foi gravado vale. So entra o que e do teste em diante
export function juntarDt(antes: OpDt[], novas: OpDt[]): OpDt[] {
  const m = new Map<string, OpDt>();
  for (const o of novas) if (o.dia >= REGRA_DT.desde) m.set(`${o.dia}_${o.symbol}`, o);
  for (const o of antes) if (o.ret !== null || !m.has(`${o.dia}_${o.symbol}`)) m.set(`${o.dia}_${o.symbol}`, o);
  return [...m.values()].sort((a, b) => b.dia - a.dia || a.symbol.localeCompare(b.symbol));
}

export type PlacarDt = { n: number; abertas: number; acerto: number; media: number; pior: number; melhor: number; total: number; queda: number };
// Capital do day trade dividido igualmente entre as moedas (1/3 em cada operacao), sem alavancagem
export function placarDt(ops: OpDt[]): PlacarDt {
  const f = ops.filter((o) => o.ret !== null).sort((a, b) => a.dia - b.dia), r = f.map((o) => o.ret as number);
  const dias = new Map<number, number>();
  for (const o of f) dias.set(o.dia, (dias.get(o.dia) ?? 0) + (o.ret as number) / REGRA_DT.moedas);
  let eq = 1, pico = 1, queda = 0;
  for (const x of dias.values()) { eq *= 1 + x; pico = Math.max(pico, eq); queda = Math.min(queda, eq / pico - 1); }
  return {
    n: r.length, abertas: ops.length - r.length, acerto: r.length ? r.filter((x) => x > 0).length / r.length : 0,
    media: r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0, pior: r.length ? Math.min(...r) : 0, melhor: r.length ? Math.max(...r) : 0, total: eq - 1, queda,
  };
}
