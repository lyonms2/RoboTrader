// Crescimento do patrimonio: de onde veio o aumento, se ganhou da inflacao e do CDI, e onde chega. Puro: sem tela e sem banco.
// Imoveis e veiculos ficam fora de tudo aqui: o valor deles e informado a mao.
import { cdiFactor, dayBR, type FinGroup } from "./financeMath";
import type { MonthDoc } from "./gastos";
import type { NetWorthDoc } from "./patrimonio";
import type { FinanceDoc } from "./types";

const DIA = 86_400_000;
const noon = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const diasEntre = (a: string, b: string) => Math.round((noon(b) - noon(a)) / DIA);
export const MIN_DIAS = 7; // abaixo disso nao ha o que dizer
export const MIN_PCT = 30; // a comparacao em % so aparece com um mes de historico

// Quanto cada classe costuma render num dia, no maximo. Mudou mais que isso = dinheiro que entrou, saiu ou foi corrigido
const MOVE: Partial<Record<FinGroup, number>> = { reserva: 0.02, rendafixa: 0.02, acoes: 0.08, fiis: 0.05, outro: 0.1, dolar: 0.04, cripto: 0.25 };
// Dolar e cripto andam juntos: trocar um pelo outro na carteira nao e ganho nem perda
const CLASSES: FinGroup[][] = [["reserva"], ["rendafixa"], ["acoes"], ["fiis"], ["outro"], ["dolar", "cripto"]];

export type Salto = { de: string; dia: string; v: number };
export type Origem = {
  de: string; ate: string; dias: number; ini: number; fim: number;
  rendeu: number; guardou: number; // guardou = todo o resto: o que sobrou, divida paga e cadastro novo
  ret: number | null; // rendimento dos investimentos no periodo, sem o efeito dos aportes (null = sem investimento)
  salto: Salto | null; // maior mudanca de um dia que os lancamentos nao explicam
};

// Dinheiro que rendeu e caiu na conta: receitas da categoria Rendimentos com nome de juros ou provento. Aluguel e outras
// entradas guardadas nessa categoria nao vem dos investimentos daqui (os imoveis estao fora)
const PROVENTO = /rendiment|juros|dividendo|provento|\bjcp\b|\bjscp\b|cupom/i;
const recebidos = (months: Record<string, MonthDoc>) => Object.values(months).flatMap((m) => m.items).filter((g) => g.cat === "Rendimentos" && PROVENTO.test(g.desc) && g.tipo === "receita" && !g.card && !g.inv);

export function origem(hist: NetWorthDoc[], live: NetWorthDoc | null, months: Record<string, MonthDoc>, start?: string | null, maxDias = 365): Origem | null {
  const todos = [...hist.filter((h) => h.day !== live?.day), ...(live ? [live] : [])].filter((h) => h.byGroup && !h.partial?.length).sort((a, b) => a.day.localeCompare(b.day));
  const ult = todos[todos.length - 1];
  if (!ult) return null;
  const pts = todos.filter((h) => (!start || h.day >= start) && diasEntre(h.day, ult.day) <= maxDias);
  if (pts.length < 2) return null;
  const liq = (h: NetWorthDoc) => h.net - (h.byGroup.bens ?? 0);
  const v = (h: NetWorthDoc, g: FinGroup) => h.byGroup[g] ?? 0;
  const prov = recebidos(months);
  // lancamentos com investimento ligado: o valor do cofrinho ja muda no dia deles
  const ligados = Object.values(months).flatMap((m) => m.items).filter((g) => g.inv);
  const contas = Object.values(months).flatMap((m) => m.items).filter((g) => g.tipo !== "neutro");
  let rendeu = 0, fator = 1, investiu = false, salto: Salto | null = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dias = Math.max(1, diasEntre(a.day, b.day));
    const no = (d: string) => d > a.day && d <= b.day;
    const aporte = ligados.filter((g) => no(g.d)).reduce((s, g) => s + g.v, 0) > 0;
    let r = 0, base = 0;
    for (const c of CLASSES) {
      const de = c.reduce((s, g) => s + v(a, g), 0), d = c.reduce((s, g) => s + v(b, g), 0) - de;
      base += Math.max(0, de);
      if (!(de > 0)) continue;
      // num dia de aporte ligado, a renda fixa so conta o que cabe num rendimento comum
      const lim = c.reduce((s, g) => s + MOVE[g]! * Math.max(0, v(a, g)), 0) * Math.sqrt(dias) * (aporte && (c[0] === "reserva" || c[0] === "rendafixa") ? 0.1 : 1);
      if (Math.abs(d) <= lim) r += d;
    }
    r += prov.filter((g) => no(g.d)).reduce((s, g) => s + g.v, 0);
    rendeu += r;
    if (base > 0) { investiu = true; fator *= 1 + r / base; }
    const pulo = liq(b) - liq(a) - r;
    const lanc = contas.filter((g) => no(g.d) && (g.tipo === "receita") === (pulo > 0)).reduce((s, g) => s + g.v, 0);
    if (Math.abs(pulo) > Math.max(1000, 0.25 * Math.abs(liq(a)), lanc * 1.2) && Math.abs(pulo) > Math.abs(salto?.v ?? 0)) salto = { de: a.day, dia: b.day, v: pulo };
  }
  const p0 = pts[0], ini = liq(p0), fim = liq(ult);
  return { de: p0.day, ate: ult.day, dias: diasEntre(p0.day, ult.day), ini, fim, rendeu, guardou: fim - ini - rendeu, ret: investiu ? fator - 1 : null, salto };
}

// CDI do periodo (100%, sem imposto). null = a serie nao cobre o comeco
export function cdiPeriodo(f: FinanceDoc | null, de: string, ate: string): number | null {
  if (!f?.cdi.d.length || f.cdi.d[0] > de) return null;
  return cdiFactor(f, de, 1, ate) - 1;
}

// IPCA do periodo: mes a mes, na proporcao dos dias. Mes ainda nao divulgado usa a media dos ultimos 12
export function ipcaPeriodo(f: FinanceDoc | null, de: string, ate: string): number | null {
  if (f?.ipca12m == null) return null;
  const medio = (1 + f.ipca12m) ** (1 / 12) - 1;
  const mapa = new Map((f.ipcaM?.m ?? []).map((m, i) => [m, f.ipcaM!.v[i] / 100]));
  let fac = 1;
  for (let m = de.slice(0, 7); m <= ate.slice(0, 7);) {
    const [y, mm] = m.split("-").map(Number), fimMes = new Date(Date.UTC(y, mm, 1)).toISOString().slice(0, 10), n = diasEntre(`${m}-01`, fimMes);
    const a = de > `${m}-01` ? de : `${m}-01`, b = ate < fimMes ? ate : fimMes;
    fac *= (1 + (mapa.get(m) ?? medio)) ** (Math.max(0, diasEntre(a, b)) / n);
    m = fimMes.slice(0, 7);
  }
  return fac - 1;
}

// ---------- onde chega ----------
export const CENARIOS = [{ id: "fraco", nome: "Fraco", t: 0.02 }, { id: "medio", nome: "Médio", t: 0.04 }, { id: "bom", nome: "Bom", t: 0.06 }] as const;
// Em dinheiro de hoje: taxa ja sem a inflacao e o valor guardado sobe com ela. Patrimonio negativo nao rende: so vai sendo coberto
export function futuro(ini: number, mes: number, taxa: number, n: number): number {
  const i = (1 + taxa) ** (1 / 12) - 1;
  if (ini < 0) { // primeiro cobre o que falta
    if (mes * n <= -ini) return ini + mes * n;
    const k = Math.ceil(-ini / mes);
    return futuro(ini + mes * k, mes, taxa, n - k);
  }
  return i ? ini * (1 + i) ** n + (mes * ((1 + i) ** n - 1)) / i : ini + mes * n;
}

// ---------- robos na mesma regua ----------
// Dolar num dia: a ultima cotacao ate ele
export function dolarEm(f: FinanceDoc | null, dia: string): number | null {
  const d = f?.usd?.d ?? [];
  let r: number | null = null;
  for (let i = 0; i < d.length && d[i] <= dia; i++) r = f!.usd!.v[i];
  return r;
}
export type LinhaRobo = { desde: string; dias: number; ret: number; cambio: boolean; cdi: number | null; dif: number | null };
// retUsd = resultado em dolar desde "desde" (ms). Em reais entra a variacao do dolar no mesmo periodo
export function roboCdi(f: FinanceDoc | null, desde: number, retUsd: number, agora = Date.now()): LinhaRobo {
  const de = dayBR(desde + 3 * 3_600_000), ate = dayBR(agora), dias = Math.max(0, diasEntre(de, ate));
  const a = dolarEm(f, de), b = f?.usdbrl ?? null;
  const cambio = dias > 0 && !!a && !!b;
  const ret = cambio ? (1 + retUsd) * (b! / a!) - 1 : retUsd;
  const cdi = dias > 0 ? cdiPeriodo(f, de, ate) : null;
  return { desde: de, dias, ret, cambio, cdi, dif: cdi === null || !cambio ? null : ret - cdi };
}
