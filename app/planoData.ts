"use client";
// Junta os numeros das financas e separa por pergunta: agenda (Inicio), problemas, dados a arrumar e dicas (Meu plano)
import { useMemo } from "react";
import { buildAlerts, type SmartAlert } from "@/lib/alerts";
import { accountBalance, accountsStatus, fixoActive, fixoReajPending, investFlows, monthIncomes, monthLabel, monthOf, recvStatus, todayBR, type GastosSetup } from "@/lib/gastos";
import { financeSummary } from "@/lib/financeMath";
import { atrasos, base, foraDoComum, pareceVale, pilares, problemas, projecao, type Destino, type Pilar, type PlanoIn, type Problema, type Projecao } from "@/lib/plano";
import { fechadasSemImportar } from "@/lib/fatura";
import { budgetAlerts, reviewCount, upcoming } from "./gastosShared";
import type { NetWorthDoc } from "@/lib/patrimonio";
import type { Ctx } from "./OverviewBlocks";

export type Money = Ctx & { nwHist: NetWorthDoc[]; nwPicos?: NetWorthDoc[] };
// go/anchor: tela e bloco; open: ficha de investimento. d: data (ordena a agenda)
export type Aviso = { id: string; who: string; tone: "warn" | "info"; text: string; go: Destino; anchor?: string; open?: string; d?: string; problema?: string;
  // resposta de um toque: vale = entrada de uso restrito; umavez = fora das medias; comum = fica como esta
  acoes?: { label: string; kind: "vale" | "umavez" | "comum" | "ir"; ref: string; m?: string }[];
};
export type PlanoData = {
  input: PlanoIn; pilares: Pilar[]; problemas: Problema[]; adiados: Problema[]; proj: Projecao; resumo: string;
  agenda: Aviso[]; dados: Aviso[]; dicas: Aviso[];
};

const fmt = (v: number, d = 2) => (Math.abs(v) < 0.5 / 10 ** d ? 0 : v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const brl = (v: number) => `R$ ${fmt(v)}`;
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// Uma frase para o topo da tela
function frase(pil: Pilar[], late: number, b: ReturnType<typeof base>) {
  const ruins = pil.filter((p) => p.estado === "problema" || p.estado === "atencao");
  if (pil.filter((p) => p.estado === "dados").length >= 4) return "Ainda faltam dados para ler sua situação. Comece por Arrumar os dados ou importe os últimos 2 meses de extrato.";
  const partes: string[] = [];
  const folga = b.ok && b.sobra >= b.renda * 0.1;
  if (late) partes.push(plural(late, "conta atrasada", "contas atrasadas"));
  if (b.ok) {
    if (b.sobra < -0.004) partes.push(`saem ${brl(-b.sobra)} a mais do que entram por mês`);
    else partes.push(`${b.sobra < b.renda * 0.1 ? "pouca folga no mês: " : ""}sobram ${brl(b.sobra)} de cada ${brl(b.renda)} que entram`);
  }
  if (!partes.length) return ruins.length ? `${plural(ruins.length, "ponto pede", "pontos pedem")} atenção.` : "Nada fora do lugar.";
  const cap = (t: string) => `${t[0].toUpperCase()}${t.slice(1)}`;
  return folga ? `${partes.map(cap).join(". ")}.` : `${cap(partes.join(" e "))}.`;
}

export function buildPlano(money: Money, plan: GastosSetup["plan"] = money.setup.plan): PlanoData {
  const { months, setup, cfg, fin, wallet, nwHist } = money;
  const today = todayBR(), m = monthOf(today);
  const up = upcoming(months, setup);
  const acct = accountBalance(months, setup);
  const spend = money.spend?.value ?? cfg.monthlyCost ?? null;
  const s = financeSummary(cfg.finance ?? [], fin, wallet, spend ?? undefined, acct?.value, investFlows(months));
  // saldo de conta restrita (vale) nao paga contas
  const sumRestrito = accountsStatus(months, setup).rows.filter((r) => r.acc.restrita).reduce((t, r) => t + r.now, 0);
  const input: PlanoIn = {
    months, setup: { ...setup, plan }, up, saldo: acct ? acct.value - sumRestrito : null, spend, reserve: s.reserve, reserveMeta: plan?.reservaMeses ?? cfg.target?.reserveMonths,
    goalValue: (id) => { const g = (setup.goals ?? []).find((x) => x.id === id); return g?.inv ? s.rows.find((r) => r.item.id === g.inv && r.item.kind !== "bem")?.value ?? 0 : g?.saved ?? 0; },
    goalReserva: (id) => { const g = (setup.goals ?? []).find((x) => x.id === id); return !!g?.inv && !!(cfg.finance ?? []).find((x) => x.id === g.inv)?.reserva; },
  };
  const alerts: SmartAlert[] = buildAlerts({ months, setup, up, saldo: input.saldo, avg: money.spend, reserve: s.reserve, reserveMonths: s.reserveMonths, hist: nwHist });
  for (const b of budgetAlerts(months, setup))
    alerts.push({ id: `planejado:${b.c.id}:${m}`, kind: b.pct > 1 ? "problema" : "dica", prio: 2, tone: "warn", who: "Planejado", fin: "cards", v: b.pct > 1 ? b.used - b.c.budget! : undefined,
      text: `${b.c.name}: ${brl(b.used)} na fatura aberta, ${fmt(b.pct * 100, 0)}% do planejado (${brl(b.c.budget!)})` });

  const pil = pilares(input);
  const proj = projecao(input);
  const all = problemas(input, alerts, proj);
  const snooze = plan?.snooze ?? {};
  const adiado = (p: Problema) => (snooze[p.id] ?? "") > today;
  const probs = all.filter((p) => !adiado(p));

  // agenda: so o que tem data
  const agenda: Aviso[] = [];
  const at = atrasos({ months, up });
  for (const p of at.certos) agenda.push({ id: `late:${p.desc}:${p.d}`, problema: `late:${p.ref ?? p.desc}:${p.d}`, who: "Pagar", tone: "warn", d: p.d, text: `${p.desc}: ${brl(p.v)} venceu em ${dm(p.d)}`,
    go: p.loan ? "loans" : p.card ? "cards" : "lanc", anchor: p.loan || p.card ? undefined : "mes-contas" });
  for (const p of at.duvida) agenda.push({ id: `late:${p.desc}:${p.d}`, who: "Pagar", tone: "info", d: p.d, text: `${p.desc} costuma sair até o dia ${p.d.slice(8, 10)} e ainda não veio no extrato (${brl(p.v)})`, go: "lanc", anchor: "mes-contas" });
  for (const x of alerts) if (x.kind === "agenda") agenda.push({ id: x.id, who: x.who, tone: x.tone, d: x.id.slice(-10), text: x.text, go: x.fin, anchor: x.fin === "lanc" ? "mes-contas" : undefined });
  for (const r of setup.recvs ?? []) {
    const st = recvStatus(r, months);
    const d = st.rows.find((x) => x.status === "atrasada")?.due;
    if (st.late) agenda.push({ id: `recv:${r.id}:${m}`, who: "Receber", tone: "warn", d, text: `${r.name}: ${plural(st.late, "parcela atrasada", "parcelas atrasadas")} (${brl(st.lateV)})`, go: "recv" });
  }
  for (const b of monthIncomes(m, months[m]?.items ?? [], setup, months))
    if (!b.paid && b.d < today) agenda.push({ id: `inc:${b.ref}:${m}`, who: "Receber", tone: "info", d: b.d, text: `${b.desc} costuma cair até o dia ${b.d.slice(8, 10)} e ainda não veio no extrato (${brl(b.v)})`, go: "lanc", anchor: "mes-contas" });
  agenda.sort((x, y) => (x.d ?? today).localeCompare(y.d ?? today));

  // dados: nao e problema de dinheiro, so deixa os numeros mais certos
  const dados: Aviso[] = alerts.filter((x) => x.kind === "dado").map((x) => ({ id: x.id, who: x.who, tone: "info", text: x.text, go: x.fin }));
  // o que falta para os pilares terem numero
  const semDado = (id: Pilar["id"]) => pil.find((p) => p.id === id)?.estado === "dados";
  if (semDado("sobra")) dados.unshift({ id: "falta-meses", who: "Dados", tone: "info", text: "Importe o extrato dos últimos 2 meses (ou lance entradas e saídas)", go: "lanc" });
  if (input.saldo === null) dados.unshift({ id: "falta-saldo", who: "Dados", tone: "info", text: "Cadastre suas contas e informe o saldo de hoje", go: "bens" });
  const rc = reviewCount(months, setup);
  if (rc) dados.unshift({ id: "revisar", who: "Lançamentos", tone: "info", text: `${plural(rc, "ponto", "pontos")} para revisar nos lançamentos`, go: "lanc", anchor: "mes-revisar" });
  for (const f of setup.fixos) if (fixoActive(f, m) && fixoReajPending(f, m))
    dados.push({ id: `reaj:${f.id}:${m}`, who: "Fixo", tone: "info", text: `${f.desc} reajusta este mês: atualize o novo valor`, go: "lanc", anchor: "mes-contas" });
  // cofrinho sem conferir com o app do banco ha mais de 30 dias (o estimado vai se afastando do real)
  for (const it of cfg.finance ?? []) {
    if (it.kind !== "caixa" || it.ignore) continue;
    const check = it.checks?.[it.checks.length - 1]?.d ?? "";
    const atDay = it.balanceAt ? new Date(it.balanceAt - 3 * 3_600_000).toISOString().slice(0, 10) : "";
    const last = check > atDay ? check : atDay;
    const dd = last ? Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${last}T12:00:00Z`)) / 86_400_000) : 0;
    if (dd > 30) dados.push({ id: `chk:${it.id}:${m}`, who: "Cofrinho", tone: "info", text: `Confira o saldo de ${it.name} no app do banco (última conferência há ${dd} dias)`, go: "invest", open: it.id });
  }
  for (const f of fechadasSemImportar(setup, months, today, plan?.comum))
    dados.push({ id: `fat:${f.card.id}:${f.fm}`, who: "Cartão", tone: "info", text: `A fatura de ${monthLabel(f.fm, true).split(" de ")[0].toLowerCase()} do ${f.card.name} fechou (${brl(f.v)} no site, vence ${dm(f.due)}): importe para conferir com o banco`, go: "cards", open: f.card.id,
      acoes: [{ label: "Importar", kind: "ir", ref: f.card.id }, { label: "Já conferi", kind: "comum", ref: `fat:${f.card.id}:${f.fm}` }] });
  for (const f of pareceVale(setup, plan?.comum))
    dados.push({ id: `vale:${f.id}`, who: "Entrada", tone: "info", text: `${f.desc} só compra comida? Se sim, ela não deve contar para pagar contas`, go: "lanc", anchor: "mes-contas",
      acoes: [{ label: "Só comida", kind: "vale", ref: f.id }, { label: "É dinheiro livre", kind: "comum", ref: `vale:${f.id}` }] });
  for (const x of foraDoComum(months, setup, plan?.comum))
    dados.push({ id: `unico:${x.g.id}`, who: "Média", tone: "info", text: `${x.g.desc.slice(0, 60)} (${brl(x.g.v)} em ${dm(x.g.d)}) pesa ${brl(x.pesa)} por mês na previsão. Foi só uma vez?`, go: "lanc",
      acoes: [{ label: "Só uma vez", kind: "umavez", ref: x.g.id, m: x.m }, { label: "É comum", kind: "comum", ref: x.g.id }] });
  const dicas: Aviso[] = alerts.filter((x) => x.kind === "dica").map((x) => ({ id: x.id, who: x.who, tone: x.tone, text: x.text, go: x.fin, anchor: x.id.startsWith("orc-80:") ? "mes-orc" : undefined }));

  return { input, pilares: pil, problemas: probs, adiados: all.filter(adiado), proj, resumo: frase(pil, at.certos.length, base(months)), agenda, dados, dicas };
}

// So recalcula quando os dados de financas mudam (o preco do cripto atualiza a tela a cada 30 s)
export function usePlano(money: Money, plan: GastosSetup["plan"] = money.setup.plan) {
  return useMemo(() => buildPlano(money, plan), // eslint-disable-line
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [money.months, money.setup, money.cfg, money.fin, money.wallet, money.spend, money.nwHist, plan]);
}

// Bloco da tela que o botao do problema abre
export const ancora = (p: Problema) => (/^orc:/.test(p.id) ? "mes-orc" : /^(sobra$|ritmo:)/.test(p.id) ? "mes-cat" : p.open === "metas" ? "metas" : p.go === "lanc" ? "mes-contas" : undefined);
