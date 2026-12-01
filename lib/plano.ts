import {
  CARD_PAY_CAT, RECV_OUT_CAT, TRANSFER_CAT, accIdOf, accountsOf, addMonths, descKey, umaVezDe, billActive, budgetSpent, cardStatus, catLabel, dayIn, dirOf, faturaMonth, fixoActive, fixoExpected, fixoValue,
  goalStatus, isCardCredit, loanStatus, mesesCheios, monthBills, monthDiff, monthIncomes, monthLabel, monthOf, recvStatus, subCharges, summarize, todayBR,
  type Gasto, type GastosSetup, type MonthDoc,
} from "./gastos";
import type { SmartAlert } from "./alerts";

// Meu plano: le os numeros que ja existem e responde 4 perguntas: como estou (pilares), o que corrigir (problemas),
// vai faltar dinheiro (projecao de 12 meses) e para onde vou (passos). So fatos da conta da pessoa: nunca indica produto.
// Tudo aqui e calculo puro (sem tela e sem banco).

// Faixas dos semaforos: sao do site (nao sao norma oficial) e aparecem explicadas na tela
export const FAIXAS = {
  minMeses: 2, // meses fechados com entradas e saidas; menos que isso = "faltam dados"
  sobraOk: 0.1, // sobra >= 10% da renda
  dividaOk: 0.2, dividaMax: 0.35, // parcelas / renda
  reservaMin: 1, reservaMeta: 6, // meses de gasto
  dias: 15, perto: 3, // contas em dia: janela do saldo e "vence em poucos dias"
  folga: 0.1, // sobra depois das contas da janela menor que 10% delas = saldo apertado
};
export type Estado = "ok" | "atencao" | "problema" | "dados";
export type PilarId = "sobra" | "contas" | "dividas" | "reserva" | "metas";
// num/frase/conta: textos curtos; conta = linhas do "como foi calculado"
export type Pilar = { id: PilarId; nome: string; estado: Estado; num: string; frase: string; conta: [string, string][] };
export type Destino = "lanc" | "cards" | "loans" | "bens" | "invest" | "recv" | "plano";
export type Problema = { id: string; grave: 1 | 2 | 3; titulo: string; motivo: string; valor: number | null; porMes?: boolean; go: Destino; open?: string; acao: string };
type Up = { d: string; desc: string; v: number; late: boolean; loan?: boolean; card?: boolean; once?: boolean; ref?: string; sug?: boolean };
export type PlanoIn = {
  months: Record<string, MonthDoc>; setup: GastosSetup;
  up: Up[]; // proximos pagamentos (upcoming)
  saldo: number | null; // total em conta hoje
  spend: number | null; // gasto medio por mes
  reserve: number; reserveMeta?: number; // R$ na reserva e meta em meses
  goalValue: (goalId: string) => number; // quanto ja tem cada meta
  goalReserva?: (goalId: string) => boolean; // meta que acompanha a propria reserva (nao vira passo repetido)
};

const num = (v: number, d = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const brl = (v: number) => `${v < -0.004 ? "−" : ""}R$ ${num(Math.abs(v))}`;
const pct = (v: number) => `${num(v * 100, 1)}%`;
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const days = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const sum = (l: number[]) => l.reduce((t, v) => t + v, 0);
const mean = (l: number[]) => (l.length ? sum(l) / l.length : 0);
const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b); const k = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const cents = (v: number) => Math.round(v * 100) / 100;
const daysIn = (m: string) => Number(dayIn(m, 31).slice(8, 10));

// ---------- base: meses fechados ----------
// Ultimos 3 meses fechados com entradas E saidas da conta (mes so com um dos lados nao diz nada sobre a sobra)
export function base(months: Record<string, MonthDoc>) {
  const cur = monthOf(todayBR());
  const l = mesesCheios(months, cur).map((m) => {
      const s = summarize(months[m].items, { m, months });
      return { m, s: { ...s, gastos: s.gastos - umaVezDe(months[m].items, "gasto"), receitas: s.receitas - umaVezDe(months[m].items, "receita") } };
    })
    .filter((x) => x.s.gastos > 0 && x.s.receitas > 0).slice(-3);
  const renda = mean(l.map((x) => x.s.receitas)), gastos = mean(l.map((x) => x.s.gastos));
  return { ok: l.length >= FAIXAS.minMeses, n: l.length, meses: l.map((x) => x.m), renda, gastos, sobra: renda - gastos };
}

// Parcelas (emprestimo e compra parcelada no cartao) que vencem no mes que vem
export function parcelasMes(months: Record<string, MonthDoc>, setup: GastosSetup, m = addMonths(monthOf(todayBR()), 1)) {
  const today = todayBR();
  const loans = sum(setup.loans.map((l) => (loanStatus(l, today, { months, setup }).rows.some((r) => r.m === m && r.status === "aberta") ? l.parcela : 0)));
  let cards = 0;
  for (const c of setup.cards) {
    for (const md of Object.values(months))
      for (const g of md.items)
        if (g.card === c.id && g.parc && g.parc[1] > 1 && !isCardCredit(g) && g.cat !== RECV_OUT_CAT && faturaMonth(c, g.d) === m) cards += g.tipo === "receita" ? -g.v : g.v;
    cards += cardStatus(c, months, today).all.find((f) => f.m === m)?.futuro ?? 0; // parcelas que ainda nao apareceram em extrato
  }
  return { m, loans, cards, total: loans + Math.max(0, cards) };
}

// Conta fixa atrasada que pode ser so extrato velho: nada foi importado depois do vencimento, ou ha um lancamento parecido.
// Nao vira vermelho: vira "confira" (o problema e de dado)
function lastImport(months: Record<string, MonthDoc>) {
  let last = "";
  for (const md of Object.values(months)) for (const g of md.items) if (g.ext && !g.card && g.d > last) last = g.d;
  return last;
}
export function atrasos(a: Pick<PlanoIn, "months" | "up">) {
  const last = lastImport(a.months);
  const doubt = (p: Up) => !p.loan && !p.card && !p.once && (!!p.sug || (!!last && last < p.d));
  const late = a.up.filter((p) => p.late);
  return { certos: late.filter((p) => !doubt(p)), duvida: late.filter(doubt) };
}

// Lancado na conta com data depois de hoje (ainda nao esta no saldo). Transferencia entre contas suas nao muda o total
function futuros(months: Record<string, MonthDoc>, setup: GastosSetup, ate: string) {
  const today = todayBR(), restr = naRestrita(setup);
  return Object.values(months).flatMap((md) => md.items).filter((g) => g.d > today && g.d <= ate && !g.card && !g.by && g.cat !== TRANSFER_CAT && !restr(g));
}
// Conta de uso restrito (vale-alimentacao): o que passa por ela nao paga nem recebe conta nenhuma
function naRestrita(setup: GastosSetup) {
  const accs = accountsOf(setup), ids = new Set(accs.filter((x) => x.restrita).map((x) => x.id));
  return (g: Gasto) => { const id = ids.size ? accIdOf(g, accs) : null; return !!id && ids.has(id); };
}
const usoDe = (setup: GastosSetup, ref: string) => setup.fixos.find((f) => f.id === ref)?.uso;

// Saldo dia a dia na janela: contas atrasadas saem hoje; entradas fixas previstas contam no dia em que costumam cair
export function janela(a: Pick<PlanoIn, "months" | "setup" | "up" | "saldo">) {
  const today = todayBR(), limit = plusDays(today, FAIXAS.dias), m = monthOf(today);
  const dv = new Set(atrasos(a).duvida);
  const outs = a.up.filter((p) => p.d <= limit && !dv.has(p) && !p.sug).map((p) => ({ d: p.late ? today : p.d, v: -p.v, desc: p.desc }));
  const ins = [m, addMonths(m, 1)].flatMap((mm) => monthIncomes(mm, a.months[mm]?.items ?? [], a.setup, a.months))
    .filter((b) => !b.paid && b.d >= today && b.d <= limit && !usoDe(a.setup, b.ref)?.length).map((b) => ({ d: b.d, v: b.v, desc: b.desc }));
  for (const g of futuros(a.months, a.setup, limit)) (dirOf(g) < 0 ? outs : ins).push({ d: g.d, v: dirOf(g) * g.v, desc: g.desc });
  let bal = a.saldo ?? 0, min = bal, minD = today;
  for (const e of [...outs, ...ins].sort((x, y) => x.d.localeCompare(y.d) || y.v - x.v)) { bal += e.v; if (bal < min - 0.004) { min = bal; minD = e.d; } }
  return { sai: -sum(outs.map((x) => x.v)), entra: sum(ins.map((x) => x.v)), fim: bal, min, minD, n: outs.length };
}

// ---------- 1) pilares ----------
export function pilares(a: PlanoIn): Pilar[] {
  const { months, setup } = a;
  const today = todayBR();
  const b = base(months);
  const semBase: Pick<Pilar, "estado" | "num" | "frase" | "conta"> = { estado: "dados", num: "-", frase: b.n ? "falta mais 1 mês fechado com entradas e saídas" : "lance ou importe 2 meses com entradas e saídas", conta: [] };
  const mesesTxt = b.meses.map((m) => monthLabel(m)).join(", ");
  const out: Pilar[] = [];

  const taxa = b.renda > 0 ? b.sobra / b.renda : 0;
  out.push({ id: "sobra", nome: "Sobra do mês", ...(!b.ok ? semBase : {
    estado: b.sobra < -0.004 ? "problema" as const : taxa >= (setup.plan?.sobraAlvo ?? FAIXAS.sobraOk) - 1e-9 ? "ok" as const : "atencao" as const,
    num: pct(taxa), frase: b.sobra < -0.004 ? `faltam ${brl(-b.sobra)} por mês, em média` : `sobram ${brl(b.sobra)} por mês, em média`,
    conta: [["Meses usados", mesesTxt], ["Entra por mês (média)", brl(b.renda)], ["Sai por mês (média)", brl(b.gastos)], ["Sobra", brl(b.sobra)]] as [string, string][],
  }) });

  const at = atrasos(a), j = janela(a);
  const lateV = sum(at.certos.map((p) => p.v));
  const falta = a.saldo !== null && j.min < -0.5;
  const perto = a.up.some((p) => !p.late && days(p.d, today) <= FAIXAS.perto);
  const apertado = a.saldo !== null && j.min < j.sai * FAIXAS.folga;
  const conta: [string, string][] = [["Saldo hoje", a.saldo === null ? "não informado" : brl(a.saldo)], [`Vence em ${FAIXAS.dias} dias`, brl(j.sai)], [`Entradas previstas em ${FAIXAS.dias} dias`, brl(j.entra)],
    ...(a.saldo === null ? [] : [[`Menor saldo (${dm(j.minD)})`, brl(j.min)] as [string, string]]), ...(at.duvida.length ? [["A conferir no extrato", String(at.duvida.length)] as [string, string]] : [])];
  const nada = !a.up.length && a.saldo === null;
  out.push({ id: "contas", nome: "Contas em dia", conta, ...(
    at.certos.length ? { estado: "problema", num: `${at.certos.length} ${at.certos.length > 1 ? "atrasadas" : "atrasada"}`, frase: at.certos.length > 1 ? `${brl(lateV)} em atraso` : `${at.certos[0].desc}: ${brl(lateV)}` }
    : falta ? { estado: "problema", num: `faltam ${brl(-j.min)}`, frase: `o saldo não cobre as contas até ${dm(j.minD)}` }
    : nada || a.saldo === null ? { estado: "dados", num: "-", frase: nada ? "cadastre suas contas e contas fixas" : "informe o saldo das suas contas" }
    : at.duvida.length ? { estado: "atencao", num: `${at.duvida.length} a conferir`, frase: "não apareceu no extrato importado" }
    : perto && apertado ? { estado: "atencao", num: "apertado", frase: `sobram ${brl(j.min)} depois das contas` }
    : { estado: "ok", num: "em dia", frase: j.entra > 0.004 && a.saldo < j.sai - 0.5 ? `cobre contando com ${brl(j.entra)} que devem entrar` : "o saldo cobre as próximas contas" }) as Pick<Pilar, "estado" | "num" | "frase"> });

  const p = parcelasMes(months, setup);
  const overdue = setup.cards.flatMap((c) => cardStatus(c, months, today).overdue.map((f) => f.rest));
  const peso = b.renda > 0 ? p.total / b.renda : 0;
  const contaD: [string, string][] = [[`Empréstimos (${monthLabel(p.m)})`, brl(p.loans)], [`Parcelas no cartão (${monthLabel(p.m)})`, brl(Math.max(0, p.cards))], ["Entra por mês (média)", b.ok ? brl(b.renda) : "faltam dados"],
    ...(overdue.length ? [["Fatura vencida", brl(sum(overdue))] as [string, string]] : [])];
  out.push({ id: "dividas", nome: "Dívidas", conta: contaD, ...(
    overdue.length ? { estado: "problema", num: brl(sum(overdue)), frase: "fatura vencida sem pagamento" }
    : p.total <= 0.004 ? { estado: "ok", num: "sem parcelas", frase: "nenhuma parcela vence no mês que vem" }
    : !b.ok ? { estado: "dados", num: "-", frase: `parcelas de ${brl(p.total)}; falta a renda média` }
    : { estado: peso > FAIXAS.dividaMax + 1e-9 ? "problema" : peso > FAIXAS.dividaOk + 1e-9 ? "atencao" : "ok", num: `${pct(peso)} da renda`, frase: `parcelas de ${brl(p.total)} por mês` }) as Pick<Pilar, "estado" | "num" | "frase"> });

  const meta = a.reserveMeta && a.reserveMeta > 0 ? a.reserveMeta : FAIXAS.reservaMeta;
  const rm = a.spend && a.spend > 0 ? a.reserve / a.spend : null;
  out.push({ id: "reserva", nome: "Reserva", ...(rm === null ? { estado: "dados" as const, num: "-", frase: "falta o gasto médio por mês", conta: [] } : {
    estado: rm >= meta - 1e-9 ? "ok" as const : rm >= FAIXAS.reservaMin - 1e-9 ? "atencao" as const : "problema" as const,
    num: `${num(rm, 1)} de ${num(meta, meta % 1 ? 1 : 0)} meses`, frase: `${brl(a.reserve)} de ${brl(a.spend! * meta)}`,
    conta: [["Guardado na reserva", brl(a.reserve)], ["Gasto médio por mês", brl(a.spend!)], ["Meta", `${num(meta, meta % 1 ? 1 : 0)} meses`]] as [string, string][] }) });

  const gs = (setup.goals ?? []).map((g) => ({ g, st: goalStatus(g, a.goalValue(g.id), today) }));
  const late = gs.filter((x) => x.st.late), need = sum(gs.map((x) => x.st.perMonth ?? 0));
  const contaM: [string, string][] = gs.map((x) => [x.g.name, x.st.done ? "atingida" : x.st.late ? "prazo passou" : x.st.perMonth ? `${brl(x.st.perMonth)} por mês` : `faltam ${brl(x.st.left)}`]);
  out.push({ id: "metas", nome: "Metas", conta: contaM, ...(
    !gs.length ? { estado: "dados", num: "-", frase: "nenhuma meta cadastrada" }
    : late.length ? { estado: "problema", num: `${late.length} fora do prazo`, frase: `${late[0].g.name}: faltam ${brl(late[0].st.left)}` }
    : need > 0.004 && !b.ok ? { estado: "dados", num: "-", frase: `pedem ${brl(need)} por mês; falta a sobra média` }
    : need > Math.max(0, b.sobra) + 0.004 && need > 0.004 ? { estado: "atencao", num: "acima da sobra", frase: `pedem ${brl(need)} por mês; sobram ${brl(Math.max(0, b.sobra))}` }
    : { estado: "ok", num: gs.every((x) => x.st.done) ? "atingidas" : "no ritmo", frase: need > 0.004 ? `pedem ${brl(need)} por mês` : "sem valor mensal pendente" }) as Pick<Pilar, "estado" | "num" | "frase"> });
  return out;
}

// ---------- 2) projecao ----------
export type Linha = { id: string; label: string; v: number };
export type MesProj = { m: string; ini: number; linhas: Linha[]; fim: number; marcos: string[] };
export type ESe = { entra?: number; menos?: number; parcela?: { v: number; n: number } }; // por mes, a partir do mes que vem (nao grava nada)
export type Projecao = { ok: boolean; motivo?: string; meses: MesProj[]; premissas: string[]; alerta?: string };

// O que sobra do historico depois de tirar o que ja entra por outro caminho (fixos, emprestimos, faturas, a receber):
// outras entradas e gasto do dia a dia, por mes
function resto(months: Record<string, MonthDoc>, setup: GastosSetup, meses: string[]) {
  // fixos valem tambem para tras: cadastrar hoje um fixo que ja era pago nao pode contar duas vezes
  const fixos = setup.fixos.map((f) => (f.once ? f : { ...f, start: undefined, end: undefined }));
  const s2: GastosSetup = { ...setup, fixos };
  const salario = setup.fixos.some((f) => f.entrada && f.cat === "Salario" && fixoActive(f, monthOf(todayBR())));
  const loanIds = new Set(setup.loans.map((l) => l.id)), recvIds = new Set((setup.recvs ?? []).map((r) => r.id)), fixoIds = new Set(fixos.map((f) => f.id));
  const recvG = new Set((setup.recvs ?? []).flatMap((r) => recvStatus(r, months).rows.flatMap((x) => (x.g ? [x.g.id] : []))));
  const ins: number[] = [], outs: number[] = [], vales: Record<string, number[]> = {}, porCat: Record<string, number>[] = [], itens: { m: string; g: Gasto }[] = [];
  const restr = naRestrita(setup), comUso = setup.fixos.filter((f) => f.entrada && f.uso?.length);
  for (const m of meses) {
    const items = months[m]?.items ?? [];
    const pagos = new Set(monthBills(m, items, s2, months).flatMap((b) => [b.paid?.id, b.sug?.id]).filter(Boolean) as string[]);
    const inc = monthIncomes(m, items, s2, months);
    const veio = new Set(inc.flatMap((b) => (b.paid ? [b.paid.id] : [])));
    // vale recebido em conta comum (na conta restrita ele ja esta separado)
    for (const f of comUso) { const p = inc.find((b) => b.ref === f.id)?.paid; (vales[f.id] ??= []).push(p && !restr(p) ? p.v : 0); }
    const cat: Record<string, number> = {};
    const loan = (g: Gasto) => (g.ref && loanIds.has(g.ref)) || (g.cat === "Emprestimos" && setup.loans.some((l) => Math.abs(l.parcela - g.v) <= l.parcela * 0.05));
    let i = 0, o = 0;
    for (const g of items) {
      if (g.card || g.by || g.umaVez || restr(g)) continue;
      const ref = !!g.ref && fixoIds.has(g.ref);
      if (g.tipo === "receita") { if (!veio.has(g.id) && !ref && !(g.ref && recvIds.has(g.ref)) && !recvG.has(g.id) && !(salario && g.cat === "Salario")) i += g.v; }
      else if (g.tipo === "gasto" && g.cat !== CARD_PAY_CAT && !pagos.has(g.id) && !ref && !loan(g)) { o += g.v; cat[g.cat] = (cat[g.cat] ?? 0) + g.v; itens.push({ m, g }); }
    }
    ins.push(i); outs.push(o); porCat.push(cat);
  }
  // entradas: o menor entre media e mediana (um 13o ou venda isolada nao vira renda de todo mes)
  // vale: so o que costuma chegar e virar compra nas categorias dele (o resto nao ajuda a pagar conta)
  const gastoEm = (uso: string[]) => mean(porCat.map((c) => sum(uso.map((u) => c[u] ?? 0))));
  const vale = comUso.map((f) => ({ f, v: Math.min(mean(vales[f.id] ?? []), gastoEm(f.uso!)) }));
  return { entra: Math.min(mean(ins), median(ins)), sai: mean(outs), vale, itens };
}

export function projecao(a: Pick<PlanoIn, "months" | "setup" | "saldo">, n = 12, ese: ESe = {}): Projecao {
  const { months, setup } = a;
  const b = base(months);
  if (a.saldo === null) return { ok: false, motivo: "Informe o saldo das suas contas.", meses: [], premissas: [] };
  if (!b.ok) return { ok: false, motivo: "Faltam 2 meses fechados com entradas e saídas.", meses: [], premissas: [] };
  const today = todayBR(), cur = monthOf(today), day = Number(today.slice(8, 10));
  const r = resto(months, setup, b.meses);
  const itemsCur = months[cur]?.items ?? [];
  const jaEntrou = resto(months, setup, [cur]).entra; // outras entradas que ja cairam neste mes
  const resta = (daysIn(cur) - day) / daysIn(cur); // parte do mes que ainda falta
  const loans = setup.loans.map((l) => ({ l, st: loanStatus(l, today, { months, setup }) }));
  const recvs = (setup.recvs ?? []).filter((x) => x.kind !== "conta").map((x) => ({ r: x, st: recvStatus(x, months, today) }));
  const esperado = (f: GastosSetup["fixos"][number], m: string) => (f.varia ? fixoExpected(f, cur, months) : fixoValue(f, m));
  // compra no cartao marcada como "foi so uma vez": fora da media das faturas
  const unicas = (c: GastosSetup["cards"][number], m: string) => sum(Object.values(months).flatMap((md) => md.items).filter((g) => g.umaVez && g.card === c.id && g.tipo === "gasto" && faturaMonth(c, g.d) === m).map((g) => g.v));
  // por cartao: media das 3 ultimas faturas fechadas (desde a primeira acompanhada; mes sem fatura conta zero)
  const cards = setup.cards.map((c) => {
    const all = cardStatus(c, months, today).all;
    const open = faturaMonth(c, today);
    const firstF = all[0]?.m ?? "";
    const fechadas = [0, 1, 2, 3, 4].map((k) => addMonths(open, -1 - k)).filter((m) => firstF && m >= firstF).slice(0, 3);
    const vs = fechadas.map((m) => Math.max(0, (all.find((f) => f.m === m)?.v ?? 0) - unicas(c, m)));
    // a primeira fatura acompanhada costuma vir pela metade: se for menos da metade das outras, fica fora da media
    if (vs.length > 1 && fechadas[vs.length - 1] === firstF && vs[vs.length - 1] < mean(vs.slice(0, -1)) / 2) vs.pop();
    return { c, all, open, media: mean(vs) };
  });
  const subsFut = (c: GastosSetup["cards"][number], m: string, open: string) => (m > open ? sum(subCharges(c, m).filter((g) => faturaMonth(c, g.d) === m).map((g) => g.v)) : 0);

  const meses: MesProj[] = [];
  let bal = a.saldo;
  for (let k = 0; k < n; k++) {
    const m = addMonths(cur, k);
    const L: Linha[] = [], marcos: string[] = [];
    const add = (id: string, label: string, v: number) => { const c = cents(v); if (Math.abs(c) >= 0.01) L.push({ id, label, v: c }); };
    // entradas
    const incCur = k === 0 ? monthIncomes(m, itemsCur, setup, months) : [];
    for (const { f, v } of r.vale) {
      if (!fixoActive(f, m) || (k === 0 && incCur.find((x) => x.ref === f.id)?.paid)) continue;
      add(`vale:${f.id}`, `${f.desc} (o que vira compra)`, k === 0 ? v * resta : v);
    }
    if (k === 0) for (const x of incCur) { if (!x.paid && !usoDe(setup, x.ref)?.length) add(`in:${x.ref}`, x.desc, x.v); }
    else for (const f of setup.fixos) if (f.entrada && !f.uso?.length && fixoActive(f, m)) add(`in:${f.id}`, f.desc, esperado(f, m));
    for (const { r: x, st } of recvs) for (const row of st.rows) if (row.m === m && row.status === "aberta") add(`recv:${x.id}`, `${x.name} (a receber)`, x.parcela);
    add("in", "Outras entradas (média)", k === 0 ? Math.max(0, r.entra - jaEntrou) : r.entra);
    // fixos fora do cartao (os do cartao entram pela fatura)
    if (k === 0) for (const x of monthBills(m, itemsCur, setup, months)) { if (x.fixo && !x.paid && !x.sug && !x.card) add(`fixo:${x.ref}`, x.desc, -x.v); }
    else for (const f of setup.fixos) if (!f.entrada && !f.card && (f.once ? f.start === m && billActive(f, m, setup, months) : fixoActive(f, m))) add(`fixo:${f.id}`, f.desc, -esperado(f, m));
    // emprestimos (no mes atual, tambem as atrasadas)
    for (const { l, st } of loans) {
      const q = st.rows.filter((x) => (k === 0 ? x.m <= m && (x.status === "atrasada" || (x.status === "aberta" && x.m === m)) : x.m === m && x.status === "aberta")).length;
      if (q) add(`loan:${l.id}`, q > 1 ? `${l.name} (${q} parcelas)` : l.name, -l.parcela * q);
      if (st.left > 0 && st.end === m) marcos.push(`Acaba ${l.name}: ${brl(l.parcela)} a menos por mês`);
    }
    // faturas: fechada = o valor dela; as outras, o maior entre o ja comprometido e a media
    for (const { c, all, open, media } of cards) {
      const f = all.find((x) => x.m === m);
      const prev = k === 0 ? sum(all.filter((x) => x.status === "vencida" && x.m < m).map((x) => x.rest)) : 0;
      const rest = (f?.rest ?? 0) + subsFut(c, m, open);
      const v = f && (f.status === "paga" || f.status === "fechada" || f.status === "vencida") ? f.rest
        : m < open ? 0 : Math.max(rest, media - (f?.paid ?? 0));
      add(`card:${c.id}`, `Fatura ${c.name}`, -(v + prev));
    }
    // no mes atual: o que ja foi lancado para os proximos dias entra pelo valor lancado e sai da media do dia a dia
    if (k === 0) {
      const fut = futuros(months, setup, dayIn(m, 31));
      add("fut", "Já lançado para os próximos dias", sum(fut.map((g) => dirOf(g) * g.v)));
      add("dia", "Dia a dia (média)", -Math.max(0, r.sai * resta - resto({ [m]: { items: fut } }, setup, [m]).sai));
    } else add("dia", "Dia a dia (média)", -r.sai);
    if (k > 0) {
      if (ese.entra) add("ese:in", "E se: entrar mais", ese.entra);
      if (ese.menos) add("ese:menos", "E se: gastar menos", ese.menos);
      if (ese.parcela && k <= ese.parcela.n) add("ese:parc", "E se: parcela nova", -ese.parcela.v);
    }
    for (const f of setup.fixos) if (!f.once && f.end === m) marcos.push(`Último mês de ${f.desc}`);
    for (const g of setup.goals ?? []) if (g.by === m) marcos.push(`Prazo da meta ${g.name}`);
    const ini = bal;
    bal = cents(bal + sum(L.map((x) => x.v)));
    meses.push({ m, ini, linhas: L, fim: bal, marcos });
  }
  // entradas cadastradas bem acima do que entrou de verdade: a previsao pode estar otimista
  const prev = meses[1] ? sum(meses[1].linhas.filter((l) => l.v > 0 && !l.id.startsWith("ese:") && !l.id.startsWith("recv:")).map((l) => l.v)) : 0;
  const alerta = prev > b.renda * 1.1 + 0.5 ? `A previsão conta com ${brl(prev)} de entradas por mês; nos últimos meses entraram ${brl(b.renda)} em média.` : undefined;
  const premissas = [
    `Médias de ${b.meses.map((m) => monthLabel(m)).join(", ")}.`,
    "Fatura: o maior entre o que já está comprometido e a média das últimas 3 fechadas.",
    "O que você guarda ou investe não entra como gasto.",
    ...(r.vale.length ? [`${r.vale.map((x) => x.f.desc).join(" e ")} não paga contas: entra só até o que costuma virar compra nas categorias permitidas.`] : []),
    ...(setup.fixos.some((f) => f.entrada) ? [] : ["Sem entrada fixa cadastrada: usamos a média do que entrou."]),
  ];
  return { ok: true, meses, premissas, ...(alerta ? { alerta } : {}) };
}
// Gasto grande que aparece num mes so e pesa na media do dia a dia: o membro diz se foi uma vez so ou se e comum
export function foraDoComum(months: Record<string, MonthDoc>, setup: GastosSetup, comum: string[] = setup.plan?.comum ?? []) {
  const b = base(months);
  if (!b.ok) return [];
  const { itens } = resto(months, setup, b.meses);
  return itens.filter(({ m, g }) => g.v >= 300 && g.v >= b.gastos * 0.2 && !comum.includes(g.id)
    && !itens.some((o) => o.m !== m && descKey(o.g.desc) === descKey(g.desc) && o.g.v >= g.v * 0.5))
    .sort((x, y) => y.g.v - x.g.v).slice(0, 3).map(({ m, g }) => ({ m, g, pesa: g.v / b.n }));
}
// Entrada fixa com cara de vale e sem uso marcado
export const pareceVale = (setup: GastosSetup, comum: string[] = setup.plan?.comum ?? []) =>
  setup.fixos.filter((f) => f.entrada && !f.uso?.length && fixoActive(f, monthOf(todayBR())) && !comum.includes(`vale:${f.id}`) && /\bvale\b|refei|aliment|\bv[ar]\b|\bticket\b/i.test(f.desc));

// Primeiro mes que fecha no vermelho e o pior deles
export function vermelho(p: Projecao) {
  const neg = p.meses.filter((x) => x.fim < -0.5);
  return neg.length ? { primeiro: neg[0], pior: neg.reduce((a, x) => (x.fim < a.fim ? x : a)), n: neg.length } : null;
}

// ---------- 3) problemas ----------
// So o que da para corrigir, do mais grave para o mais caro. Nao ha "dispensar": some quando os dados mostram que resolveu
export function problemas(a: PlanoIn, alerts: SmartAlert[] = [], proj: Projecao = projecao(a)): Problema[] {
  const { months, setup } = a;
  const today = todayBR(), m = monthOf(today);
  const out: Problema[] = [];
  const b = base(months);
  for (const p of atrasos(a).certos)
    out.push({ id: `late:${p.ref ?? p.desc}:${p.d}`, grave: 1, titulo: `${p.desc}: venceu`, valor: p.v, go: p.loan ? "loans" : p.card ? "cards" : "lanc", open: p.ref, acao: "Pagar ou ligar",
      motivo: `Venceu em ${dm(p.d)} (há ${days(today, p.d)} ${days(today, p.d) === 1 ? "dia" : "dias"}) e não achamos o pagamento. Se já pagou, é só ligar.` });
  const j = janela(a);
  if (a.saldo !== null && j.min < -0.5)
    out.push({ id: "saldo", grave: 1, titulo: "O saldo não cobre as próximas contas", valor: -j.min, go: "lanc", acao: "Ver as contas",
      motivo: `Até ${dm(j.minD)} o saldo de ${brl(a.saldo)} fica ${brl(-j.min)} abaixo do que vence.` });
  if (b.ok && b.sobra < -0.004)
    out.push({ id: "sobra", grave: 2, titulo: "Você gasta mais do que ganha", valor: -b.sobra, porMes: true, go: "lanc", acao: "Ver os gastos",
      motivo: `Entram ${brl(b.renda)} e saem ${brl(b.gastos)} por mês (média de ${b.n} meses).` });
  const v = proj.ok ? vermelho(proj) : null;
  // se a falta ja aparece na janela de 15 dias, o mes atual nao repete
  const red = v && !(v.primeiro.m === m && j.min < -0.5) ? v : null;
  if (red)
    out.push({ id: `vermelho:${red.primeiro.m}`, grave: 2, titulo: `${monthLabel(red.primeiro.m, true)} fecha no vermelho`, valor: -red.primeiro.fim, go: "plano", open: red.primeiro.m, acao: "Ver o mês",
      motivo: red.n > 1 ? `São ${red.n} meses negativos na previsão; o pior é ${monthLabel(red.pior.m)} (${brl(red.pior.fim)}).` : "É o único mês negativo nos próximos 12." });
  const p = parcelasMes(months, setup);
  if (b.ok && p.total > b.renda * FAIXAS.dividaMax + 0.004)
    out.push({ id: "dividas", grave: 2, titulo: "Parcelas pesam demais", valor: p.total, porMes: true, go: p.loans >= p.cards ? "loans" : "cards", acao: "Ver as parcelas",
      motivo: `São ${pct(p.total / b.renda)} da renda média; acima de ${num(FAIXAS.dividaMax * 100, 0)}% o site marca como problema.` });
  if (a.spend && a.spend > 0 && a.reserve < a.spend * FAIXAS.reservaMin - 0.004)
    out.push({ id: "reserva", grave: 2, titulo: "A reserva não cobre 1 mês", valor: a.spend * FAIXAS.reservaMin - a.reserve, go: "invest", acao: "Ver a reserva",
      motivo: `Há ${brl(a.reserve)} guardados e o gasto médio é ${brl(a.spend)} por mês.` });
  const gs = (setup.goals ?? []).map((g) => ({ g, st: goalStatus(g, a.goalValue(g.id), today) }));
  for (const x of gs.filter((y) => y.st.late))
    out.push({ id: `meta:${x.g.id}`, grave: 3, titulo: `O prazo da meta ${x.g.name} passou`, valor: x.st.left, go: "invest", open: "metas", acao: "Ajustar a meta", motivo: `Era até ${monthLabel(x.g.by!)} e ainda faltam ${brl(x.st.left)}.` });
  const need = sum(gs.map((x) => x.st.perMonth ?? 0));
  if (b.ok && need > 0.004 && need > Math.max(0, b.sobra) + 0.004)
    out.push({ id: "metas", grave: 3, titulo: "As metas pedem mais do que sobra", valor: need - Math.max(0, b.sobra), porMes: true, go: "invest", open: "metas", acao: "Ajustar as metas", motivo: `Pedem ${brl(need)} por mês e sobram ${brl(Math.max(0, b.sobra))}.` });
  const spent = budgetSpent(months, setup, m);
  for (const [c, lim] of Object.entries(setup.budgets ?? {}))
    if (lim > 0 && (spent[c] ?? 0) > lim + 0.005)
      out.push({ id: `orc:${c}`, grave: 3, titulo: `${catLabel(c)} acima do seu limite`, valor: spent[c] - lim, go: "lanc", acao: "Ver esses gastos", motivo: `${brl(spent[c])} de ${brl(lim)} neste mês.` });
  // os outros avisos que sao problema (limite do cartao, ritmo do mes, reserva caindo)
  for (const x of alerts)
    if (x.kind === "problema" && !/^(saldo|orc-over):/.test(x.id)) out.push({ id: x.id, grave: 3, titulo: x.who === "Planejado" ? "Fatura acima do planejado" : x.who === "Cartão" ? "Limite do cartão quase no fim" : x.who === "Reserva" ? "A reserva diminuiu" : "Gastos acima do ritmo", valor: x.v ?? null, go: x.fin, acao: "Ver", motivo: `${x.text}.` });
  return out.sort((x, y) => x.grave - y.grave || (y.valor ?? 0) - (x.valor ?? 0));
}

// ---------- 4) passos ----------
export type Passo = { id: string; tipo: "dia" | "divida" | "reserva" | "meta" | "investir"; nome: string; estado: "feito" | "agora" | "depois" | "naocabe"; falta: number; porMes: number | null; quando: string | null; foraPrazo?: boolean; frase: string };
const HORIZONTE = 120; // meses

// Cada mes libera so o que pode sair sem deixar nenhum mes seguinte abaixo do saldo com que este mes fecha (a folga da conta fica).
// Os passos recebem em ordem: o primeiro leva tudo ate completar, e o que sobra passa para o proximo
export function passos(a: PlanoIn, plan: GastosSetup["plan"] = a.setup.plan): { lista: Passo[]; pulados: { id: string; nome: string }[]; ok: boolean } {
  const { months, setup } = a;
  const today = todayBR(), cur = monthOf(today);
  const proj = projecao(a, HORIZONTE);
  const E = proj.ok ? proj.meses.map((x) => x.fim) : [];
  const piso = plan?.folga ?? Math.max(0, E[0] ?? 0); // quanto fica sempre na conta
  type Def = { id: string; tipo: Passo["tipo"]; nome: string; need: (k: number) => number; falta: number; frase: string; by?: string; loan?: GastosSetup["loans"][number] };
  const defs: Def[] = [];
  const at = atrasos(a).certos, lateV = cents(sum(at.map((p) => p.v)));
  defs.push({ id: "dia", tipo: "dia", nome: "Pôr as contas em dia", falta: lateV, need: () => lateV, frase: lateV ? `${at.length} em atraso: ${brl(lateV)}.` : a.saldo === null && !a.up.length ? "Cadastre suas contas para começar." : "Nada em atraso." });

  const open = setup.loans.map((l) => ({ l, st: loanStatus(l, today, { months, setup }) })).filter((x) => x.st.left > 0);
  const comJuros = open.filter((x) => (x.l.rate ?? 0) > 0).sort((x, y) => y.l.rate! - x.l.rate!);
  const jeito = plan?.divida ?? "juros";
  const alvo = jeito === "saldo" ? [...open].sort((x, y) => x.st.saldo - y.st.saldo)[0] : jeito === "parcela" ? [...open].sort((x, y) => y.l.parcela - x.l.parcela)[0]
    : comJuros[0] ?? [...open].sort((x, y) => x.st.left - y.st.left)[0];
  const nomeDivida = jeito === "saldo" ? "Dívida menor" : jeito === "parcela" ? "Dívida de maior parcela" : comJuros.length ? "Dívida mais cara" : "Dívida";
  if (alvo) {
    const { l, st } = alvo;
    // quanto quita no fim do mes k (as parcelas do caminho seguem sendo pagas)
    const quita = (k: number) => {
      const left = st.rows.filter((r) => r.status === "aberta" && monthDiff(cur, r.m) > k).length;
      const j = (l.rate ?? 0) / 100;
      return cents(j > 0 ? (l.parcela * (1 - (1 + j) ** -left)) / j : l.parcela * left);
    };
    defs.push({ id: `divida:${l.id}`, tipo: "divida", nome: `${open.length > 1 ? nomeDivida : "Dívida"}: ${l.name}`, falta: cents(st.saldo), need: quita, loan: l,
      frase: `${st.left} ${st.left > 1 ? "parcelas" : "parcela"}, ${brl(st.saldo)}.${jeito !== "juros" || comJuros.length || open.length === 1 ? "" : " Informe os juros dos empréstimos para saber qual é a mais cara."}` });
  }
  const meta = a.reserveMeta && a.reserveMeta > 0 ? a.reserveMeta : FAIXAS.reservaMeta;
  if (a.spend && a.spend > 0) {
    const falta = cents(Math.max(0, a.spend * meta - a.reserve));
    defs.push({ id: "reserva", tipo: "reserva", nome: `Reserva de ${num(meta, meta % 1 ? 1 : 0)} meses`, falta, need: () => falta, frase: falta ? `Faltam ${brl(falta)}.` : "Meta completa." });
  }
  const faltaReserva = defs.find((x) => x.id === "reserva")?.falta ?? 0;
  for (const g of setup.goals ?? []) {
    const st = goalStatus(g, a.goalValue(g.id), today);
    // meta ligada a um cofrinho da reserva: enquanto a reserva nao completa, o passo da reserva ja cuida dela
    if (faltaReserva > 0.004 && !plan?.skip?.includes("reserva") && a.goalReserva?.(g.id)) continue;
    defs.push({ id: `meta:${g.id}`, tipo: "meta", nome: `Meta: ${g.name}`, falta: cents(st.left), need: () => cents(st.left), by: g.by, frase: st.done ? "Meta atingida." : `Faltam ${brl(st.left)}${g.by ? ` até ${monthLabel(g.by)}` : ""}.` });
  }
  defs.push({ id: "investir", tipo: "investir", nome: "Investir na sua alocação", falta: Infinity, need: () => Infinity, frase: "Segue as % que você definiu em Alocação alvo." });

  const order = plan?.order ?? [], skip = new Set(plan?.skip ?? []);
  const pos = (id: string, i: number) => { const k = order.indexOf(id); return k >= 0 ? k : order.length + i; };
  const sorted = defs.map((d, i) => ({ d, p: pos(d.id, i) })).sort((x, y) => x.p - y.p).map((x) => x.d);
  const ativos = sorted.filter((d) => !skip.has(d.id));

  const lista: Passo[] = [];
  let k0 = 1, preso = false; // preso = um passo anterior nao termina no horizonte: os seguintes ficam sem data
  for (const d of ativos) {
    // sem saldo e sem contas cadastradas nao da para dizer que esta em dia
    if (d.falta <= 0.004 && !(d.tipo === "dia" && a.saldo === null && !a.up.length)) { lista.push({ id: d.id, tipo: d.tipo, nome: d.nome, estado: "feito", falta: 0, porMes: null, quando: null, frase: d.frase }); continue; }
    let got = 0, k1 = 0, porMes: number | null = null, fim: number | null = null;
    if (d.tipo === "dia") {
      // as atrasadas ja saem do mes atual na projecao: ficam em dia no primeiro mes que fecha sem faltar
      const k = proj.ok ? E.findIndex((v) => v >= -0.004) : -1;
      fim = k >= 0 ? k : null;
      if (fim !== null) k0 = Math.max(k0, fim);
    } else if (proj.ok && !preso) {
      for (let k = Math.max(1, k0); k < E.length; k++) {
        const need = d.need(k);
        if (got >= need - 0.004) { fim = k; break; } // a divida pode acabar pelas proprias parcelas
        let min = Infinity;
        for (let q = k; q < E.length; q++) min = Math.min(min, E[q]);
        const take = cents(Math.min(Math.max(0, min - piso), need - got));
        if (take > 0.004) {
          if (!k1) k1 = k;
          got = cents(got + take);
          for (let q = k; q < E.length; q++) E[q] -= take;
        }
        if (got >= need - 0.004) { fim = k; break; }
      }
      if (fim !== null) {
        if (d.loan) { // quitou antes: as parcelas seguintes deixam de sair; o que sobrou do valor juntado volta
          const l = d.loan, f = fim;
          const rows = loanStatus(l, today, { months, setup }).rows.filter((r) => r.status === "aberta" && monthDiff(cur, r.m) > f).map((r) => monthDiff(cur, r.m));
          const troco = cents(Math.max(0, got - d.need(f)));
          for (let q = f; q < E.length; q++) E[q] += troco + l.parcela * rows.filter((x) => x <= q).length;
        }
        k0 = fim;
      } else preso = true;
    }
    if (fim !== null && k1 && got > 0.004) porMes = cents(got / (fim - k1 + 1)); // media do que o passo recebe
    const quando = fim !== null ? addMonths(cur, fim) : null;
    const foraPrazo = d.tipo === "meta" && proj.ok && (d.by ? !quando || quando > d.by : !quando);
    lista.push({ id: d.id, tipo: d.tipo, nome: d.nome, estado: foraPrazo ? "naocabe" : "depois", falta: d.falta, porMes, quando: d.tipo === "investir" ? null : quando, ...(foraPrazo ? { foraPrazo } : {}), frase: d.frase });
  }
  const agora = lista.find((x) => x.estado !== "feito" && (proj.ok || x.tipo !== "investir"));
  if (agora) agora.estado = "agora";
  return { lista, pulados: sorted.filter((d) => skip.has(d.id)).map((d) => ({ id: d.id, nome: d.nome })), ok: proj.ok };
}
