import type { Firestore } from "firebase-admin/firestore";
import { fetch4h } from "./market";
import { SYMBOLS } from "./types";
import { avaliar4h, juntar4h, placar4h, REGRA_4H, type Agora4h, type Op4h, type QuatroDoc } from "./quatro";

const DIA = 86_400_000;
const pc = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1).replace(".", ",")}%`;
const moeda = (s: string) => s.replace("USDT", "");

// Refaz os ultimos ~115 dias pelos candles de 4 horas e junta ao placar gravado (daytrade/quatro, so o dono le).
// Uma execucao perdida do agendador nao perde operacao. Devolve os avisos novos (cada um sai uma vez so).
export async function refreshQuatro(db: Firestore, agora: number, avisados: Record<string, string>): Promise<string[]> {
  const ref = db.doc("daytrade/quatro");
  const antes = ((await ref.get()).data() as QuatroDoc | undefined)?.ops ?? [];
  const res = await Promise.all(SYMBOLS.map(async (s) => avaliar4h(s, await fetch4h(s), agora)));
  const ops = juntar4h(antes, res.flatMap((r) => r.ops));
  await ref.set({ at: agora, ops, agora: res.map((r) => r.agora).filter((a): a is Agora4h => !!a) } satisfies QuatroDoc);
  return avisos4h(ops, agora, avisados);
}

function avisos4h(ops: Op4h[], agora: number, avisados: Record<string, string>): string[] {
  const out: string[] = [], p = placar4h(ops);
  for (const s of SYMBOLS) {
    const o = ops.find((x) => x.symbol === s); // a mais nova da moeda
    if (!o) continue;
    const chave = `${o.t}${o.ret === null ? "" : "_fim"}`, quando = o.fim ?? o.t;
    if (avisados[`q4_${s}`] === chave) continue;
    avisados[`q4_${s}`] = chave;
    if (agora - quando > DIA) continue; // velho demais para avisar
    out.push(o.ret === null ? `4 horas NO PAPEL: entrou em ${moeda(s)} a ${o.entrada}.` : `4 horas NO PAPEL: saiu de ${moeda(s)} a ${o.saida}, ${pc(o.ret)}. Placar: ${p.n} de ${REGRA_4H.meta} operacoes, ${pc(p.total)}.`);
  }
  return out;
}
