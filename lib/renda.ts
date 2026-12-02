import type { ProvDoc, ProvTipo } from "./b3";
import type { FinRow } from "./financeMath";
import { mesesDaJanela, recebido12m, ritmo, type Div } from "./proventos";
import type { FinanceDoc } from "./types";

// Minha renda: o que os papeis pagaram em 12 meses. Com extrato da B3 = o que caiu de verdade; sem extrato = estimativa
// pela data ex, so depois da compra; sem extrato e sem data da compra = nao da para saber (nunca vira zero calado)
export type Pgto = { d: string; v: number; t?: ProvTipo; q?: number };
export type TipoPapel = "acao" | "fii" | "etf" | "bdr" | "outro";
export type LinhaRenda = {
  tk: string; nome: string; tipo: TipoPapel; fonte: "extrato" | "estimado" | "semdata";
  total: number; pgtos: Pgto[]; todos: Pgto[]; // 12 meses; todos = tudo o que o extrato tem
  amort: number; // amortizacoes em 12 meses (devolvem o proprio dinheiro, ficam fora da renda)
  itens: string[]; // ids dos cadastros (vazio = nao esta mais na carteira)
  qty: number; custo: number | null; valor: number | null; novo: boolean; // novo = menos de 12 meses na carteira
  rt: ReturnType<typeof ritmo> | null; meses: number; // meses com data ex em 12 meses
  preco: number | null; ultimaEx: Div | null;
};
const dia = (t: number) => new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
const r2 = (v: number) => Math.round(v * 100) / 100;
const ANO = 365 * 86_400_000;

// tipo do papel: pela cotacao; sem ela, so o que o codigo garante (BDR termina em 31 a 39; 11 pode ser FII, ETF ou unit)
export function tipoPapel(tk: string, q?: { type: "acao" | "fii" | "etf" }): TipoPapel {
  const n = Number(tk.slice(4));
  if (n >= 31 && n <= 39) return q?.type === "etf" ? "etf" : "bdr";
  if (q) return q.type;
  return n >= 3 && n <= 8 ? "acao" : "outro";
}

export function minhaRenda(rows: FinRow[], fin: FinanceDoc | null, doc: ProvDoc | null, gasto: number | null, now = Date.now()) {
  const hoje = dia(now), de = dia(now - ANO);
  const held: Record<string, FinRow[]> = {};
  for (const r of rows) if (r.item.kind === "acao" && r.item.ticker && !r.item.ignore) (held[r.item.ticker.toUpperCase()] ??= []).push(r);
  // marcado "fora do patrimonio" fica fora tambem daqui, mesmo com extrato
  const fora = new Set(rows.filter((r) => r.item.kind === "acao" && r.item.ignore && r.item.ticker).map((r) => r.item.ticker!.toUpperCase()).filter((t) => !held[t]));
  const noExtrato = (tk: string) => !!(doc && (doc.prov[tk]?.length || doc.ops[tk]?.length));
  const tks = [...new Set([...Object.keys(held), ...Object.keys(doc?.prov ?? {})])].filter((t) => !fora.has(t));
  const linhas: LinhaRenda[] = [];
  for (const tk of tks) {
    const hs = held[tk] ?? [], q = fin?.quotes?.[tk];
    const qty = hs.reduce((s, r) => s + (r.item.qty ?? 0), 0);
    const base = {
      tk, nome: q?.name ?? doc?.nomes?.[tk] ?? "", tipo: tipoPapel(tk, q), itens: hs.map((r) => r.item.id), qty,
      custo: hs.length && hs.every((r) => r.cost !== null && r.cost > 0) ? hs.reduce((s, r) => s + r.cost!, 0) : null,
      valor: hs.length && hs.every((r) => r.value !== null) ? hs.reduce((s, r) => s + r.value!, 0) : null,
      novo: hs.some((r) => !!r.item.since && r.item.since > now - ANO),
      rt: q ? ritmo(q.divs, now) : null, preco: q?.price ?? null,
      meses: new Set((q?.divs ?? []).filter((d) => d.t > now - ANO && d.t <= now).map((d) => dia(d.t).slice(0, 7))).size,
      ultimaEx: (q?.divs ?? []).filter((d) => d.t <= now).at(-1) ?? null,
    };
    if (noExtrato(tk)) {
      const ps = doc!.prov[tk] ?? [];
      const todos = ps.filter((p) => p.t !== "amortizacao" && p.d <= hoje).map((p) => ({ d: p.d, v: p.v, t: p.t, ...(p.q !== undefined ? { q: p.q } : {}) })).sort((a, b) => b.d.localeCompare(a.d));
      const pgtos = todos.filter((p) => p.d > de);
      const amort = r2(ps.filter((p) => p.t === "amortizacao" && p.d > de && p.d <= hoje).reduce((s, p) => s + p.v, 0));
      if (!hs.length && !pgtos.length) continue; // vendida e sem pagamento em 12 meses
      linhas.push({ ...base, fonte: "extrato", total: r2(pgtos.reduce((s, p) => s + p.v, 0)), pgtos, todos, amort });
      continue;
    }
    if (!q) { linhas.push({ ...base, fonte: "semdata", total: 0, pgtos: [], todos: [], amort: 0 }); continue; }
    const rec = hs.map((r) => recebido12m(q.divs, r.item.since, r.item.qty ?? 0, now));
    // sem nenhum provento em 12 meses, a data da compra nao muda nada
    if (rec.some((x) => x === null) && base.rt!.ano > 0) { linhas.push({ ...base, fonte: "semdata", total: 0, pgtos: [], todos: [], amort: 0 }); continue; }
    const porDia: Record<string, number> = {};
    hs.forEach((r, i) => { if (rec[i]) for (const d of q.divs) if (d.t > now - ANO && d.t <= now && rec[i]!.ts.includes(d.t)) porDia[dia(d.t)] = (porDia[dia(d.t)] ?? 0) + d.v * (r.item.qty ?? 0); });
    const pgtos = Object.entries(porDia).map(([d, v]) => ({ d, v: r2(v) })).sort((a, b) => b.d.localeCompare(a.d));
    linhas.push({ ...base, fonte: "estimado", total: r2(pgtos.reduce((s, p) => s + p.v, 0)), pgtos, todos: pgtos, amort: 0 });
  }
  linhas.sort((a, b) => b.total - a.total || a.tk.localeCompare(b.tk));

  const meses = mesesDaJanela(now).map((m) => ({ m, v: r2(linhas.reduce((s, l) => s + l.pgtos.filter((p) => p.d.startsWith(m)).reduce((a, p) => a + p.v, 0), 0)) }));
  const soma = (f: LinhaRenda["fonte"]) => r2(linhas.filter((l) => l.fonte === f).reduce((s, l) => s + l.total, 0));
  const real = soma("extrato"), est = soma("estimado"), total = r2(real + est);
  // rendimento: so o que esta na carteira, com custo (ou cotacao) conhecido e renda conhecida
  const taxa = (campo: "custo" | "valor") => {
    const ls = linhas.filter((l) => l.itens.length && l[campo] !== null && l[campo]! > 0 && l.fonte !== "semdata");
    const b = ls.reduce((s, l) => s + l[campo]!, 0);
    return b > 0 ? { base: r2(b), pct: ls.reduce((s, l) => s + l.total, 0) / b, n: ls.length } : null;
  };
  const normal = linhas.filter((l) => l.itens.length).reduce((s, l) => s + (l.rt?.normal ?? 0) * l.qty, 0);
  const atraso = doc?.ate ? Math.floor((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${doc.ate}T12:00:00Z`)) / 86_400_000) : null;
  return {
    linhas, meses, total, real, est, porMes: r2(total / 12), cobre: gasto && gasto > 0 ? total / 12 / gasto : null,
    sobreCusto: taxa("custo"), sobrePreco: taxa("valor"), normal: r2(normal), amort: r2(linhas.reduce((s, l) => s + l.amort, 0)),
    semData: linhas.filter((l) => l.fonte === "semdata"), novos: linhas.some((l) => l.novo && l.fonte !== "semdata"),
    // o extrato nao cobre os 12 meses inteiros (comeca depois) ou parou ha mais de 35 dias
    faltaInicio: !!doc?.de && doc.de > dia(now - ANO + 31 * 86_400_000) && linhas.some((l) => l.fonte === "extrato" && !l.novo),
    atraso: atraso !== null && atraso > 35 ? atraso : null,
  };
}

// Concentracao da renda: por empresa (ITSA3 e ITSA4 sao a mesma) ou por tipo. Fracoes somam 1
export const TIPO_NOME: Record<TipoPapel, string> = { acao: "Ações", fii: "Fundos imobiliários", etf: "ETFs", bdr: "BDRs", outro: "Outros" };
export function concentracao(linhas: LinhaRenda[], por: "empresa" | "tipo" | "setor", setorDe?: (tk: string) => string | null) {
  const g: Record<string, { v: number; tks: string[] }> = {};
  for (const l of linhas) {
    if (!(l.total > 0)) continue;
    const k = por === "empresa" ? l.tk.slice(0, 4) : por === "tipo" ? l.tipo : l.tipo === "fii" || l.tipo === "etf" || l.tipo === "bdr" ? TIPO_NOME[l.tipo] : setorDe?.(l.tk) ?? "Setor não encontrado";
    (g[k] ??= { v: 0, tks: [] }).v += l.total;
    g[k].tks.push(l.tk);
  }
  const tot = Object.values(g).reduce((s, x) => s + x.v, 0);
  return Object.entries(g).map(([k, x]) => ({ k, nome: por === "tipo" ? TIPO_NOME[k as TipoPapel] : por === "setor" ? k : x.tks.sort().join(" e "), v: r2(x.v), p: tot > 0 ? x.v / tot : 0 })).sort((a, b) => b.v - a.v);
}

// Minha regua: com a mediana por cota dos ultimos 5 anos (365 dias cada), que preco daria a taxa que a pessoa escolheu.
// E so a conta dela: nao e preco justo nem recomendacao. Menos de 3 anos com pagamento = historico curto, sem conta
export function regua(divs: Div[], preco: number | null, taxa: number, now = Date.now()) {
  const anos = [0, 1, 2, 3, 4].map((k) => divs.filter((d) => d.t > now - (k + 1) * ANO && d.t <= now - k * ANO).reduce((s, d) => s + d.v, 0));
  const pagos = anos.filter((v) => v > 0).length;
  if (pagos < 3) return { anos, mediana: null, teto: null, hoje: null };
  const s = [...anos].sort((a, b) => a - b), med = s[2];
  return { anos, mediana: med, teto: taxa > 0 ? med / taxa : null, hoje: preco ? med / preco : null };
}

// Imposto (Lei 15.270/2025, desde 01/2026): dividendos acima de R$ 50 mil no mes, pagos pela mesma empresa a pessoa fisica,
// tem 10% retidos na fonte sobre o total. Conta so dividendo de acao (JCP e rendimento de FII tem regra propria)
export const LIMITE_MES = 50_000;
export function maiorMes(linhas: LinhaRenda[]) {
  const g: Record<string, number> = {};
  for (const l of linhas) {
    if (l.tipo !== "acao") continue;
    for (const p of l.pgtos) if (p.t === undefined || p.t === "dividendo") g[`${l.tk.slice(0, 4)}|${p.d.slice(0, 7)}`] = (g[`${l.tk.slice(0, 4)}|${p.d.slice(0, 7)}`] ?? 0) + p.v;
  }
  const top = Object.entries(g).sort((a, b) => b[1] - a[1])[0];
  return top ? { raiz: top[0].split("|")[0], mes: top[0].split("|")[1], v: r2(top[1]), passou: top[1] > LIMITE_MES } : null;
}
