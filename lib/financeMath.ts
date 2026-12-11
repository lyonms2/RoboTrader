import { ritmo, teveDireito } from "./proventos";
import { walletTotals } from "./walletMath";
import type { FinanceDoc, FinItem, WalletDoc } from "./types";

// Contas das financas (roda no navegador): valor de cada investimento em R$, rendimento estimado e composicao
export type FinGroup = "reserva" | "conta" | "rendafixa" | "acoes" | "fiis" | "outro" | "cripto" | "dolar" | "bens";
export const GROUPS: { key: FinGroup; label: string }[] = [
  { key: "reserva", label: "Reserva" }, { key: "rendafixa", label: "Renda fixa" }, { key: "conta", label: "Conta corrente" }, { key: "acoes", label: "Ações e ETFs" },
  { key: "fiis", label: "FIIs" }, { key: "cripto", label: "Cripto" }, { key: "dolar", label: "Dólar (cripto)" },
  { key: "outro", label: "Outros" }, { key: "bens", label: "Bens (imóveis, veículos)" },
];

export type FinRow = {
  item: FinItem;
  group: FinGroup;
  kindLabel: string;
  value: number | null; // R$ hoje
  cost: number | null; // R$ aplicado (preco medio x qtd, ou saldo informado no cofrinho)
  price: number | null; // preco unitario atual
  change: number | null; // variacao do dia (acoes)
  monthly: number | null; // renda/rendimento estimado por mes, R$
  yieldYear: number | null; // taxa ao ano usada na estimativa (CDI x %, taxa do titulo, dividendos 12 m / preco)
  note: string;
  problem: string | null; // por que nao ha valor
  stale: string | null; // aviso de valor desatualizado
  // cofrinho: como o valor foi calculado (saldo base, rendimento, movimentos) e o bruto/liquido
  calc?: { base: number; at: number; gain: number; flows: Flow[]; gross: number; net: number | null; checkedDay: string; diff: number | null };
};

const DAY = 86_400_000;
const fmtD = (t: number) => new Date(t).toLocaleDateString("pt-BR");
const brlS = (v: number) => `R$\u00a0${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtP = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
// Dia no horario de Brasilia (AAAA-MM-DD)
export const dayBR = (t: number) => new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
const brToIso = (d: string) => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;

export const cdiDaily = (f: FinanceDoc | null) => (f?.cdi.v.length ? f.cdi.v[f.cdi.v.length - 1] / 100 : null);
export const cdiYear = (f: FinanceDoc | null) => {
  const d = cdiDaily(f);
  return d === null ? null : (1 + d) ** 252 - 1;
};

// Fator de rendimento de um % do CDI nos dias uteis a partir de "from", inclusive (sem IR).
// O banco credita o CDI do dia D na manha de D+1: o saldo visto no dia X ja tem ate X-1, entao o dia X ainda falta.
// A serie do Banco Central vai ate ontem, que e o ultimo rendimento que o banco ja creditou hoje.
export function cdiFactor(f: FinanceDoc, from: string, pct: number, to?: string) {
  let fac = 1;
  for (let i = 0; i < f.cdi.d.length; i++) if (f.cdi.d[i] >= from && (!to || f.cdi.d[i] < to)) fac *= 1 + (f.cdi.v[i] / 100) * pct;
  return fac;
}

// IR da renda fixa (tabela regressiva) e IOF dos primeiros 30 dias, sobre o rendimento
export const irRate = (days: number) => (days <= 180 ? 0.225 : days <= 360 ? 0.2 : days <= 720 ? 0.175 : 0.15);
export const iofRate = (days: number) => (days >= 30 ? 0 : Math.max(0, (30 - days) / 30) * 0.96);

// % do CDI que o cofrinho rendeu de verdade entre duas conferencias (saldo do banco), contando os movimentos ligados
// no meio. Busca binaria: o fator cresce com o %. null = poucos dias uteis, sem dados ou fora de 0-300%
export function impliedCdiPct(f: FinanceDoc, a: { d: string; v: number }, b: { d: string; v: number }, flows: Flow[]) {
  const days = f.cdi.d.filter((d) => d >= a.d && d < b.d).length;
  if (days < 5 || !(a.v > 0)) return null;
  const mid = flows.filter((x) => x.d > a.d && x.d <= b.d);
  const at = (pct: number) => a.v * cdiFactor(f, a.d, pct, b.d) + mid.reduce((s, x) => s + x.v * cdiFactor(f, x.d, pct, b.d), 0);
  let lo = 0, hi = 3;
  if (at(lo) > b.v || at(hi) < b.v) return null;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (at(m) < b.v) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// flows = depositos (+) e resgates (-) lancados em Entradas e saidas e ligados a este investimento
export type Flow = { d: string; v: number; id?: string };
// Movimento ligado que ainda nao esta dentro do saldo informado: depois do dia do saldo, ou no mesmo dia e fora da lista do que ja estava dentro
export const novoNoSaldo = (item: FinItem, x: Flow, dia: string) => x.d > dia || (x.d === dia && !!item.incl && !!x.id && !item.incl.includes(x.id));
// Ao gravar um saldo novo (conferencia ou cadastro): o que ja esta dentro dele e quanto e dinheiro seu (sem rendimento)
export function fotoDoSaldo(item: FinItem, flows: Flow[], at = Date.now()) {
  const dia = dayBR(at), antigo = item.balanceAt ?? at;
  const novos = flows.filter((x) => novoNoSaldo(item, x, dayBR(antigo)) && x.d <= dia);
  const base = item.aplicado ?? item.balance ?? 0;
  return { incl: flows.filter((x) => x.d <= dia && x.id).map((x) => x.id!), aplicado: Math.round((base + novos.reduce((s, x) => s + x.v, 0)) * 100) / 100 };
}
export function financeRow(item: FinItem, f: FinanceDoc | null, flows: Flow[] = []): FinRow {
  const base: FinRow = {
    item, group: item.reserva ? "reserva" : "outro", kindLabel: "", value: null, cost: null, price: null, change: null,
    monthly: null, yieldYear: null, note: "", problem: null, stale: null,
  };
  const monthlyOf = (value: number, year: number) => value * ((1 + year) ** (1 / 12) - 1);
  if (item.kind === "caixa") {
    const r = { ...base, kindLabel: "Conta / cofrinho", group: item.reserva ? "reserva" : "rendafixa" } as FinRow;
    const bal = item.balance ?? 0;
    const pct = (item.cdiPct ?? 100) / 100;
    // Parte com outra taxa (opcional): sai do total e rende o seu proprio %
    const p2 = item.part2 && item.part2.v > 0 ? { v: Math.min(item.part2.v, bal), pct: item.part2.pct / 100 } : null;
    const tier = p2 ? ` + ${brlS(p2.v)} a ${(p2.pct * 100).toLocaleString("pt-BR")}%` : "";
    const at = item.balanceAt ?? Date.now();
    // Depositos/resgates depois da data do saldo: cada um rende CDI a partir do proprio dia
    const fl = flows.filter((x) => novoNoSaldo(item, x, dayBR(at)));
    const net = fl.reduce((s, x) => s + x.v, 0);
    const moved = fl.length ? ` + ${fl.length} ${fl.length > 1 ? "movimentos" : "movimento"} (${net >= 0 ? "+" : "-"}R$\u00a0${Math.abs(net).toLocaleString("pt-BR", { maximumFractionDigits: 2 })})` : "";
    // Movimentos ligados ate a data do saldo ja estao dentro dele (mostra para nao parecer que sumiram)
    const inside = flows.length - fl.length;
    const incl = inside > 0 ? ` (${inside} ${inside > 1 ? "movimentos anteriores já estão" : "movimento anterior já está"} nesse saldo)` : "";
    const last0 = item.checks?.[item.checks.length - 1];
    const checked = { checkedDay: last0 && last0.d >= dayBR(at) ? last0.d : dayBR(at), diff: last0 && last0.d === dayBR(at) ? last0.bank - last0.est : null };
    const aplicado = (item.aplicado ?? bal) + net; // dinheiro seu: o lucro e tudo o que passou disso
    if (!f?.cdi.d.length) return { ...r, value: bal + net, cost: aplicado, note: `${fmtP(pct)} do CDI${tier} - saldo de ${fmtD(at)}${incl}${moved}`, problem: null,
      calc: { base: bal, at, gain: 0, flows: fl, gross: bal + net, net: null, ...checked } };
    const v2 = p2 ? p2.v * cdiFactor(f, dayBR(at), p2.pct) : 0;
    const value = (bal - (p2?.v ?? 0)) * cdiFactor(f, dayBR(at), pct) + v2 + fl.reduce((s, x) => s + x.v * cdiFactor(f, x.d, pct), 0);
    const y1 = (1 + cdiDaily(f)! * pct) ** 252 - 1;
    const y2 = p2 ? (1 + cdiDaily(f)! * p2.pct) ** 252 - 1 : y1;
    // taxa media pesada pelo valor de cada parte
    const year = value > 0 ? ((value - v2) * y1 + v2 * y2) / value : y1;
    const days = Math.floor((Date.now() - at) / DAY);
    // liquido: o rendimento estimado desde o saldo informado paga IR (pela idade da aplicacao) e IOF nos 1os 30 dias
    const gain = value - (bal + net);
    const age = Math.floor((Date.now() - (item.since ?? at)) / DAY);
    const netValue = item.shows === "liquido" ? bal + net + gain * (1 - iofRate(age)) * (1 - irRate(age)) : null;
    const calc = { base: bal, at, gain, flows: fl, gross: value, net: netValue, ...checked };
    const shown = netValue ?? value;
    return {
      ...r, value: shown, cost: aplicado, monthly: monthlyOf(shown, year) * (netValue !== null ? 1 - irRate(age) : 1), yieldYear: year, calc,
      note: `${(pct * 100).toLocaleString("pt-BR")}% do CDI${tier} - saldo de ${fmtD(at)}${incl}${moved} + rendimento estimado${netValue !== null ? " (líquido de IR)" : ""}`,
      stale: days > 60 ? `saldo informado há ${days} dias: confira no app do banco` : null,
    };
  }
  if (item.kind === "tesouro") {
    const r = { ...base, kindLabel: "Tesouro Direto", group: item.reserva ? "reserva" : "rendafixa" } as FinRow;
    const [name, venc] = (item.title ?? "").split("|");
    const t = f?.tesouro?.titles.find((x) => x.name === name && x.venc === venc);
    const qty = item.qty ?? 0;
    const cost = item.avg ? item.avg * qty : null;
    if (!t) return { ...r, cost, problem: f?.tesouro ? "título não encontrado nos preços do dia" : "preços do Tesouro ainda não carregados" };
    const value = t.pu * qty;
    const cdi = cdiYear(f);
    const ipca = f?.ipca12m ?? null;
    // Estimativa de quanto o titulo rende ao ano: Selic ~ CDI; IPCA+ = taxa + inflacao dos ultimos 12 meses; prefixado = taxa
    const year = /selic/i.test(name) ? (cdi ?? 0) + t.taxa / 100
      : /ipca/i.test(name) ? (ipca === null ? null : (1 + t.taxa / 100) * (1 + ipca) - 1)
      : t.taxa / 100;
    return {
      ...r, value, cost, price: t.pu, yieldYear: year, monthly: year === null ? null : monthlyOf(value, year),
      note: `vence ${venc} - taxa de hoje ${t.taxa.toLocaleString("pt-BR")}%${/selic/i.test(name) ? " + Selic" : /ipca/i.test(name) ? " + IPCA" : " ao ano"} - preço de ${fmtD(Date.parse(`${f!.tesouro!.date}T12:00:00`))}`,
    };
  }
  if (item.kind === "acao") {
    const tk = (item.ticker ?? "").toUpperCase();
    const q = f?.quotes?.[tk];
    const qty = item.qty ?? 0;
    const cost = item.avg ? item.avg * qty : null;
    if (!q) return { ...base, kindLabel: "Ação / FII", group: "acoes", cost, problem: "cotação ainda não carregada (clique em Atualizar cotações)" };
    const rt = ritmo(q.divs); // renda esperada = ritmo normal (pagamento extraordinario nao vira renda de todo mes)
    const value = q.price * qty;
    const past = q.divs.filter((d) => d.t <= Date.now());
    const lastDiv = past[past.length - 1];
    return {
      ...base, kindLabel: q.type === "fii" ? "FII" : q.type === "etf" ? "ETF" : "Ação", group: q.type === "fii" ? "fiis" : "acoes",
      value, cost, price: q.price, change: q.change, yieldYear: rt.normal > 0 ? rt.normal / q.price : null, monthly: rt.normal > 0 ? (rt.normal * qty) / 12 : null,
      note: rt.ano > 0
        ? `proventos 12 m: R$\u00a0${rt.ano.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} por cota - última data ex ${fmtD(lastDiv.t)}${rt.fora ? " - ano fora do padrão: a renda usa o ritmo normal" : ""}`
        : "sem proventos nos últimos 12 meses",
    };
  }
  if (item.kind === "bem") {
    // Valor informado numa data, corrigido pela valorizacao/depreciacao anual (se informada)
    const years = item.valueAt ? (Date.now() - item.valueAt) / (365.25 * DAY) : 0;
    const rate = (item.rate ?? 0) / 100;
    const value = (item.value ?? 0) * (1 + rate) ** years;
    const label = { imovel: "Imovel", terreno: "Terreno", veiculo: "Veiculo", outro: "Bem" }[item.bemType ?? "outro"];
    const age = item.valueAt ? Math.floor((Date.now() - item.valueAt) / DAY) : null;
    return {
      ...base, group: "bens", kindLabel: label, value, cost: item.paid ?? null,
      note: `valor estimado em ${item.valueAt ? fmtD(item.valueAt) : "-"}${rate ? ` (${rate > 0 ? "+" : ""}${(rate * 100).toLocaleString("pt-BR")}% ao ano)` : ""}${item.ignore ? " - não conta no patrimônio" : ""}`,
      stale: age !== null && age > 365 && !rate ? `valor de ${age} dias atrás: atualize a estimativa` : null,
    };
  }
  const days = item.valueAt ? Math.floor((Date.now() - item.valueAt) / DAY) : null;
  const fl = flows.filter((x) => !item.valueAt || x.d > dayBR(item.valueAt));
  const net = fl.reduce((s, x) => s + x.v, 0);
  return {
    ...base, kindLabel: "Outro", value: (item.value ?? 0) + net, cost: null,
    note: (item.valueAt ? `valor informado em ${fmtD(item.valueAt)}` : "valor informado") + (fl.length ? ` + ${fl.length} movimentos ligados` : ""),
    stale: days !== null && days > 90 ? `valor informado há ${days} dias: atualize` : null,
  };
}

// Comparacao com o CDI: o que o investimento rendeu desde a data da compra (valor de hoje + proventos recebidos)
// contra o mesmo dinheiro aplicado na mesma data a 100% do CDI. So Tesouro e acoes com data e preco medio
export type CdiCmp = {
  row: FinRow; since: string; days: number; cost: number; now: number; divs: number;
  ret: number; cdiRet: number; cdiValue: number; diff: number;
};
export function compareCdi(rows: FinRow[], f: FinanceDoc | null, today = Date.now()) {
  const list: CdiCmp[] = [];
  const missing: FinRow[] = [];
  const old: FinRow[] = [];
  const first = f?.cdi.d[0] ?? null;
  for (const r of rows) {
    const it = r.item;
    if ((it.kind !== "acao" && it.kind !== "tesouro") || it.ignore || r.value === null) continue;
    if (!it.since || !(r.cost !== null && r.cost > 0)) { missing.push(r); continue; }
    if (!f || !first) continue;
    const since = dayBR(it.since);
    if (since < first) { old.push(r); continue; }
    const fac = cdiFactor(f, since, 1);
    const q = it.kind === "acao" ? f.quotes?.[(it.ticker ?? "").toUpperCase()] : undefined;
    // proventos com data ex depois da compra, com a quantidade de hoje
    const divs = (q?.divs ?? []).filter((d) => teveDireito(it.since!, d.t) && d.t <= today).reduce((s, d) => s + d.v, 0) * (it.qty ?? 0);
    const now = r.value + divs;
    list.push({
      row: r, since, days: Math.floor((today - it.since) / DAY), cost: r.cost, now, divs,
      ret: now / r.cost - 1, cdiRet: fac - 1, cdiValue: r.cost * fac, diff: now - r.cost * fac,
    });
  }
  return { list, missing, old, first };
}

// Patrimonio total em R$: investimentos + carteiras cripto (dolar -> real pela PTAX)
// cash = saldo em conta (aba Entradas e saidas), entra como o grupo "Conta corrente"
export function financeSummary(items: FinItem[], f: FinanceDoc | null, wallet: WalletDoc | null, monthlyCost?: number, cash?: number | null,
  flows: Record<string, Flow[]> = {}) {
  const rows = items.map((i) => financeRow(i, f, flows[i.id]));
  const byGroup = Object.fromEntries(GROUPS.map((g) => [g.key, 0])) as Record<FinGroup, number>;
  for (const r of rows) if (!r.item.ignore) byGroup[r.group] += r.value ?? 0;
  const usd = f?.usdbrl ?? null;
  if (wallet && usd) {
    const { byClass } = walletTotals(wallet);
    byGroup.dolar += byClass.stable * usd;
    byGroup.cripto += (wallet.total - byClass.stable) * usd;
  }
  if (cash) byGroup.conta += cash;
  const total = Object.values(byGroup).reduce((s, v) => s + v, 0);
  // Lucro/prejuizo: so dos investimentos (bens ficam fora)
  // itens marcados "fora do patrimonio" tambem ficam fora do lucro e do rendimento
  const live = rows.filter((r) => !r.item.ignore);
  const withCost = live.filter((r) => r.cost !== null && r.value !== null && r.item.kind !== "bem");
  const cost = withCost.reduce((s, r) => s + r.cost!, 0);
  const gain = withCost.reduce((s, r) => s + r.value! - r.cost!, 0);
  const monthly = live.reduce((s, r) => s + (r.monthly ?? 0), 0);
  const dividends = live.filter((r) => r.item.kind === "acao").reduce((s, r) => s + (r.monthly ?? 0), 0);
  const reserve = byGroup.reserva;
  return {
    rows, byGroup, total, usd, cost, gain, monthly, dividends, reserve,
    bens: byGroup.bens, totalNoBens: total - byGroup.bens,
    reserveMonths: monthlyCost && monthlyCost > 0 ? reserve / monthlyCost : null,
    cryptoMissingFx: !!wallet && !usd,
  };
}

// Titulos do Tesouro para o formulario: "tipo|vencimento"
export const tesouroOptions = (f: FinanceDoc | null) =>
  (f?.tesouro?.titles ?? []).map((t) => ({ id: `${t.name}|${t.venc}`, label: `${t.name} ${t.venc.slice(6)}`, sort: brToIso(t.venc) }));

// ---------- alocacao alvo (o membro define as %; o site so organiza, nao recomenda) ----------
// Classes que entram nas %: sem reserva (vem antes, em meses de gasto), conta corrente e bens
export const ALLOC_GROUPS: FinGroup[] = ["rendafixa", "acoes", "fiis", "cripto", "dolar", "outro"];
// Proximo aporte: 1) completa a reserva ate a meta; 2) o resto vai para as classes abaixo do alvo, em proporcao ao que falta
// (rebalanceamento so com aporte, sem vender). Se nada esta abaixo, divide pelas proprias %
export function planAporte(byGroup: Record<string, number>, pct: Record<string, number>, reserve: { have: number; goal: number | null }, amount: number,
  groups: FinGroup[] = ALLOC_GROUPS) {
  const parts: Record<string, number> = {};
  const toReserve = reserve.goal !== null ? Math.min(amount, Math.max(0, reserve.goal - reserve.have)) : 0;
  const rest = Math.max(0, amount - toReserve);
  const cur = groups.reduce((s, g) => s + Math.max(0, byGroup[g] ?? 0), 0);
  const total = cur + rest;
  const need = Object.fromEntries(groups.map((g) => [g, Math.max(0, (pct[g] ?? 0) * total - Math.max(0, byGroup[g] ?? 0))]));
  const sum = groups.reduce((s, g) => s + need[g], 0);
  for (const g of groups) parts[g] = sum > 1e-9 ? (rest * need[g]) / sum : rest * (pct[g] ?? 0);
  // depois do aporte, quanto cada classe fica (para a rosca de dentro)
  const after = Object.fromEntries(groups.map((g) => [g, Math.max(0, byGroup[g] ?? 0) + parts[g]]));
  return { toReserve, rest, parts, after, total };
}
