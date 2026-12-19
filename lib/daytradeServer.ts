import type { Firestore } from "firebase-admin/firestore";
import { fetchHourly } from "./market";
import type { Kline } from "./strategy";
import { SYMBOLS } from "./types";
import { avaliarDt, juntarDt, placarDt, REGRA_DT, type DayTradeDoc, type HojeDt, type OpDt } from "./daytrade";

const DIA = 86_400_000;
const pc = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1).replace(".", ",")}%`;
const moeda = (s: string) => s.replace("USDT", "");

// Refaz os ultimos ~40 dias pelos candles de 1 hora e junta ao placar gravado (daytrade/main). Como as operacoes saem dos
// candles, uma execucao perdida do agendador nao perde operacao. Devolve os avisos do dia (cada um sai uma vez so).
export async function refreshDayTrade(db: Firestore, diarios: Record<string, Kline[]>, agora: number, avisados: Record<string, string>): Promise<string[]> {
  const ref = db.doc("daytrade/main");
  const antes = ((await ref.get()).data() as DayTradeDoc | undefined)?.ops ?? [];
  const res = await Promise.all(SYMBOLS.map(async (s) => avaliarDt(s, diarios[s], await fetchHourly(s), agora)));
  const ops = juntarDt(antes, res.flatMap((r) => r.ops));
  const hoje = res.map((r) => r.hoje).filter((h): h is HojeDt => !!h);
  await ref.set({ at: agora, ops, hoje } satisfies DayTradeDoc);
  return avisosDt(ops, agora, avisados);
}

function avisosDt(ops: OpDt[], agora: number, avisados: Record<string, string>): string[] {
  const hojeT = Math.floor(agora / DIA) * DIA, chave = (d: number) => new Date(d).toISOString().slice(0, 10);
  const out: string[] = [];
  const entrou = ops.filter((o) => o.dia === hojeT);
  if (entrou.length && avisados.dt_entrada !== chave(hojeT)) {
    out.push(`Day trade NO PAPEL: entrou em ${entrou.map((o) => `${moeda(o.symbol)} a ${o.entrada} (subiu ${pc(o.forca)}, normal ${pc(o.normal).slice(1)})`).join("; ")}. Sai as 21h.`);
    avisados.dt_entrada = chave(hojeT);
  }
  const ontem = hojeT - DIA, saiu = ops.filter((o) => o.dia === ontem && o.ret !== null);
  if (saiu.length && avisados.dt_saida !== chave(ontem)) {
    const p = placarDt(ops);
    out.push(`Day trade NO PAPEL: fechou ${saiu.map((o) => `${moeda(o.symbol)} ${pc(o.ret as number)}${o.motivo === "stop" ? " (stop)" : ""}`).join("; ")}. Placar: ${p.n} de ${REGRA_DT.meta} operacoes, ${pc(p.total)}.`);
    avisados.dt_saida = chave(ontem);
  }
  return out;
}
