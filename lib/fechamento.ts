import { addMonths, budgetSpent, dayIn, monthBills, monthOf, summarize, todayBR, umaVezDe, type GastosSetup, type MonthDoc } from "./gastos";
import type { NetWorthDoc } from "./patrimonio";

// Fechamento do mes: o que entrou, saiu e sobrou, o que subiu e caiu, e o que melhorou. Calculo puro, dos proprios lancamentos
export type Variacao = { cat: string; v: number; antes: number; dif: number };
export type Foto = { dia: string; net: number; dividas: number; reserva: number };
export type Fechamento = {
  m: string; entrou: number; saiu: number; sobrou: number; taxa: number | null;
  ant: { m: string; entrou: number; saiu: number; sobrou: number } | null; // mes anterior (se ha lancamentos)
  subiu: Variacao[]; caiu: Variacao[]; // categorias contra a media dos ate 3 meses anteriores
  unicos: number; // gasto marcado como "foi so uma vez"
  abertas: { desc: string; v: number }[]; // contas do mes sem pagamento achado
  orcamento: { cat: string; v: number; lim: number }[]; // limites estourados
  foto: { fim: Foto; ini: Foto } | null; // patrimonio no comeco e no fim do mes
  evol: { m: string; sobrou: number; taxa: number | null }[]; // ate 6 meses, do mais antigo
};

const temMov = (months: Record<string, MonthDoc>, m: string) => {
  const s = summarize(months[m]?.items ?? [], { m, months });
  return s.gastos > 0 || s.receitas > 0;
};
// Meses fechados com lancamento na conta, do mais novo para o mais antigo
export const mesesFechados = (months: Record<string, MonthDoc>) =>
  Object.keys(months).filter((m) => m < monthOf(todayBR()) && temMov(months, m)).sort().reverse();

export function fechamento(months: Record<string, MonthDoc>, setup: GastosSetup, m: string, hist: NetWorthDoc[] = []): Fechamento {
  const res = (x: string) => { const s = summarize(months[x]?.items ?? [], { m: x, months }); return { m: x, entrou: s.receitas, saiu: s.gastos, sobrou: s.receitas - s.gastos }; };
  const taxa = (r: { entrou: number; sobrou: number }) => (r.entrou > 0 ? r.sobrou / r.entrou : null);
  const r = res(m), antM = addMonths(m, -1);
  const prev = [1, 2, 3].map((k) => addMonths(m, -k)).filter((x) => temMov(months, x));
  // por categoria pela data da compra (inclui o cartao): mais parecido com o que a pessoa sentiu no mes
  const agora = budgetSpent(months, setup, m), antes: Record<string, number> = {};
  for (const x of prev) for (const [c, v] of Object.entries(budgetSpent(months, setup, x))) antes[c] = (antes[c] ?? 0) + v / prev.length;
  const vars: Variacao[] = prev.length ? [...new Set([...Object.keys(agora), ...Object.keys(antes)])]
    .map((cat) => ({ cat, v: agora[cat] ?? 0, antes: antes[cat] ?? 0, dif: (agora[cat] ?? 0) - (antes[cat] ?? 0) })).filter((x) => Math.abs(x.dif) >= 20 && Math.abs(x.dif) >= x.antes * 0.1) : [];
  // foto do patrimonio mais perto do fim do mes e do fim do mes anterior (ate 5 dias de distancia)
  const perto = (dia: string): Foto | null => {
    const d = (h: NetWorthDoc) => Math.abs(Date.parse(`${h.day}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000;
    const h = [...hist].sort((a, b) => d(a) - d(b))[0];
    return h && d(h) <= 5 ? { dia: h.day, net: h.net, dividas: h.dividas, reserva: h.byGroup?.reserva ?? 0 } : null;
  };
  const fim = perto(dayIn(m, 31)), ini = perto(dayIn(antM, 31));
  return {
    ...r, taxa: taxa(r), ant: temMov(months, antM) ? res(antM) : null,
    subiu: vars.filter((x) => x.dif > 0).sort((a, b) => b.dif - a.dif).slice(0, 3), caiu: vars.filter((x) => x.dif < 0).sort((a, b) => a.dif - b.dif).slice(0, 3),
    unicos: umaVezDe(months[m]?.items ?? [], "gasto"),
    abertas: monthBills(m, months[m]?.items ?? [], setup, months).filter((b) => !b.paid && !b.sug && !b.card).map((b) => ({ desc: b.desc, v: b.v })),
    orcamento: Object.entries(setup.budgets ?? {}).filter(([c, lim]) => lim > 0 && (agora[c] ?? 0) > lim + 0.005).map(([cat, lim]) => ({ cat, v: agora[cat], lim })),
    foto: fim && ini && fim.dia !== ini.dia ? { fim, ini } : null,
    evol: Array.from({ length: 6 }, (_, k) => addMonths(m, k - 5)).filter((x) => temMov(months, x)).map((x) => { const y = res(x); return { m: x, sobrou: y.sobrou, taxa: taxa(y) }; }),
  };
}
