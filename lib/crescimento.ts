// Crescimento do patrimonio: de onde veio o aumento, se ganhou da inflacao e do CDI, e onde chega. Puro: sem tela e sem banco.
// Imoveis e veiculos ficam fora de tudo aqui: o valor deles e informado a mao.
import { cdiFactor, dayBR, type FinGroup } from "./financeMath";
import type { MonthDoc } from "./gastos";
import type { NetWorthDoc } from "./patrimonio";
import type { AppConfig, FinanceDoc, FinItem, WalletHistoryDoc } from "./types";

const DIA = 86_400_000;
const noon = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const diasEntre = (a: string, b: string) => Math.round((noon(b) - noon(a)) / DIA);
export const MIN_DIAS = 7; // abaixo disso nao ha o que dizer
export const MIN_PCT = 30; // a comparacao em % so aparece com um mes de historico

// Sem quantidade nem lancamento para conferir, mudou mais que isso num dia = dinheiro que entrou ou saiu
const MOVE: Partial<Record<FinGroup, number>> = { acoes: 0.08, fiis: 0.05, outro: 0.1 };
const CAIXA = 0.001, TITULO = 0.02; // cofrinho rende ~0,06% num dia util; titulo do Tesouro oscila

export type Salto = { de: string; dia: string; v: number };
// Movimento da carteira cripto, em dolar. r = null: o site nao sabe o que foi
export type Mov = { dia: string; v: number; r: "dinheiro" | "resultado" | null; fonte: "resposta" | "lancamento" | "endereco" | null };
export type Origem = {
  de: string; ate: string; dias: number; ini: number; fim: number;
  rendeu: number; cambio: number; confirmar: number; // cambio = variacao do dolar sobre a carteira; confirmar = movimentos sem resposta
  guardou: number; // todo o resto: o que sobrou, divida paga e cadastro novo
  ret: number | null; // retorno dos investimentos, com o dolar e sem o efeito dos aportes (null = sem investimento)
  retSemDolar: number | null;
  movs: Mov[]; carteira: boolean;
  estimadoAte: string | null; // ate este dia faltam quantidades e a conta e aproximada
  salto: Salto | null; // maior mudanca de um dia que os lancamentos nao explicam
};
export type Extras = { carteira?: WalletHistoryDoc[]; fin?: FinanceDoc | null; itens?: FinItem[]; respostas?: AppConfig["movCarteira"] };

// Dinheiro que rendeu e caiu na conta: receitas da categoria Rendimentos com nome de juros ou provento. Aluguel e outras
// entradas guardadas nessa categoria nao vem dos investimentos daqui (os imoveis estao fora)
const PROVENTO = /rendiment|juros|dividendo|provento|\bjcp\b|\bjscp\b|cupom/i;

// ---------- carteira cripto, em dolar ----------
// Entre dois retratos: preco (quantidade de antes x variacao do preco) e o que sobra, que e quantidade que entrou ou saiu.
// Trocar um token por outro se anula. Sobra pequena e juro ou taxa de rede; sobra grande e movimento
export type DiaCarteira = { dia: string; t: number; total: number; y: number; mov: number; tol: number; exato: boolean; addr: boolean };
export function diasCarteira(hist: WalletHistoryDoc[]): DiaCarteira[] {
  const l = [...new Map([...hist].sort((a, b) => a.t - b.t).map((h) => [dayBR(h.t), h])).values()];
  const out: DiaCarteira[] = [];
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], dia = dayBR(b.t), raiz = Math.sqrt(Math.max(1, diasEntre(dayBR(a.t), dia))), d = b.total - a.total;
    const base = { dia, t: b.t, total: b.total };
    if (a.addr && b.addr && a.addr !== b.addr) { out.push({ ...base, y: 0, mov: d, tol: 0, exato: true, addr: true }); continue; }
    const cripto = a.total - a.byClass.stable;
    let preco = 0, tol = Math.max(5, 0.0075 * a.total * raiz) + 0.15 * Math.abs(cripto) * raiz;
    const exato = !!a.q && !!b.q;
    if (exato) {
      let entrou = 0, saiu = 0;
      for (const k of new Set([...Object.keys(a.q!), ...Object.keys(b.q!)])) {
        const [q0, v0] = a.q![k] ?? [0, 0], [q1, v1] = b.q![k] ?? [0, 0], p0 = q0 ? v0 / q0 : 0, p1 = q1 ? v1 / q1 : p0;
        if (q0) preco += q0 * (p1 - p0);
        const m = (q1 - q0) * p1;
        if (m > 0) entrou += m; else saiu -= m;
      }
      for (const [k, [s, p]] of Object.entries(a.perp ?? {})) if (b.perp?.[k]) preco += s * (b.perp[k][1] - p);
      tol = Math.max(5, 0.003 * a.total * raiz) + 0.05 * Math.min(entrou, saiu);
    }
    const sobra = d - preco, some = Math.abs(sobra) <= tol;
    out.push({ ...base, y: some ? d : preco, mov: some ? 0 : sobra, tol, exato, addr: false });
  }
  // leitura que pula e volta em ate 3 dias: nao entrou nem saiu nada
  let solto: DiaCarteira | null = null;
  for (const x of out) {
    if (!x.mov || x.addr) continue;
    if (solto && solto.mov * x.mov < 0 && diasEntre(solto.dia, x.dia) <= 3 && Math.abs(solto.mov + x.mov) <= Math.max(x.tol, 0.25 * Math.min(Math.abs(solto.mov), Math.abs(x.mov)))) {
      for (const k of [solto, x]) { k.y += k.mov; k.mov = 0; }
      solto = null;
    } else solto = x;
  }
  return out;
}

// O que foi cada movimento: a resposta da pessoa, uma compra ou venda de cripto lancada, ou uma carteira cadastrada/retirada
function explicar(ds: DiaCarteira[], months: Record<string, MonthDoc>, fx: (dia: string) => number | null, respostas: Extras["respostas"]): Mov[] {
  const lanc = Object.values(months).flatMap((m) => m.items).filter((g) => g.cat === "Compra de cripto" || g.cat === "Venda de cripto");
  const usados = new Set<string>();
  return ds.filter((x) => x.mov).map((x) => {
    const m = { dia: x.dia, v: x.mov };
    if (x.addr) return { ...m, r: "dinheiro", fonte: "endereco" };
    const resp = respostas?.[x.dia];
    if (resp && Math.abs(resp.v - x.mov) <= Math.max(5, 0.2 * Math.abs(x.mov))) return { ...m, r: resp.r, fonte: "resposta" };
    const brl = Math.abs(x.mov) * (fx(x.dia) ?? 0);
    const g = lanc.find((k) => !usados.has(k.id) && (k.cat === "Compra de cripto") === x.mov > 0 && Math.abs(diasEntre(k.d, x.dia)) <= 4 && Math.abs(k.v - brl) <= 0.08 * brl);
    if (!g) return { ...m, r: null, fonte: null };
    usados.add(g.id);
    return { ...m, r: "dinheiro", fonte: "lancamento" };
  });
}

export function origem(hist: NetWorthDoc[], live: NetWorthDoc | null, months: Record<string, MonthDoc>, start?: string | null, maxDias = 365, x: Extras = {}): Origem | null {
  const todos = [...hist.filter((h) => h.day !== live?.day), ...(live ? [live] : [])].filter((h) => h.byGroup && !h.partial?.length).sort((a, b) => a.day.localeCompare(b.day));
  const ult = todos[todos.length - 1];
  if (!ult) return null;
  const pts = todos.filter((h) => (!start || h.day >= start) && diasEntre(h.day, ult.day) <= maxDias);
  if (pts.length < 2) return null;
  const p0 = pts[0], fin = x.fin ?? null, itens = x.itens ?? [];
  const liq = (h: NetWorthDoc) => h.net - (h.byGroup.bens ?? 0);
  const v = (h: NetWorthDoc, g: FinGroup) => h.byGroup[g] ?? 0;
  const lancs = Object.values(months).flatMap((m) => m.items);
  const prov = lancs.filter((g) => g.cat === "Rendimentos" && PROVENTO.test(g.desc) && g.tipo === "receita" && !g.card && !g.inv);
  const ligados = lancs.filter((g) => g.inv), contas = lancs.filter((g) => g.tipo !== "neutro");
  const doGrupo = new Map(itens.map((i) => [i.id, i.reserva ? "reserva" : i.kind === "caixa" || i.kind === "tesouro" ? "rendafixa" : i.kind === "outro" ? "outro" : null] as const));
  const temTitulo = (g: FinGroup) => itens.some((i) => i.kind === "tesouro" && doGrupo.get(i.id) === g);
  const ligado = (g: FinGroup, de: string, ate: string) => ligados.filter((k) => k.d > de && k.d <= ate && (doGrupo.get(k.inv!) ?? g) === g).reduce((s, k) => s + (k.io === "in" ? -k.v : k.v), 0);

  // carteira: dolar de cada dia e o que aconteceu nela
  const W = (h: NetWorthDoc) => v(h, "dolar") + v(h, "cripto");
  const cart = diasCarteira(x.carteira ?? []);
  const fxDe = (dia: string) => dolarEm(fin, dia) ?? fin?.usdbrl ?? null;
  const movs = explicar(cart.filter((c) => c.dia > p0.day && c.dia <= ult.day), months, fxDe, x.respostas);
  const movDia = new Map(movs.map((m) => [m.dia, m]));
  const comHist = cart.length ? dayBR(Math.min(...(x.carteira ?? []).map((h) => h.t))) : null;

  let rendeu = 0, cambio = 0, confirmar = 0, fator = 1, fatorSem = 1, investiu = false, salto: Salto | null = null, estimadoAte: string | null = null;
  const vistos = new Set<string>(); // papeis que ja apareceram
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dias = Math.max(1, diasEntre(a.day, b.day)), raiz = Math.sqrt(dias);
    const no = (d: string) => d > a.day && d <= b.day;
    let r = 0, base = 0, cam = 0, conf = 0;
    // acoes, FIIs e Tesouro com quantidade: preco e rendimento; quantidade a mais e compra, pelo preco pago
    const detalhe = !!a.itens && !!b.itens, resto = { a: {} as Partial<Record<FinGroup, number>>, b: {} as Partial<Record<FinGroup, number>> };
    for (const id of Object.keys(a.itens ?? {})) vistos.add(id);
    if (detalhe) for (const id of new Set([...Object.keys(a.itens!), ...Object.keys(b.itens!)])) {
      const o = a.itens![id], n = b.itens![id], v0 = o ? o.q * o.p : 0, v1 = n ? n.q * n.p : 0;
      if (o) resto.a[o.g] = (resto.a[o.g] ?? 0) + v0;
      if (n) resto.b[n.g] = (resto.b[n.g] ?? 0) + v1;
      if (!n) continue; // vendeu tudo: saiu pelo preco de antes
      if (!o) { // papel novo: comprado dentro do periodo, conta desde o preco pago; antigo so cadastrado agora nao rendeu aqui
        const since = itens.find((k) => k.id === id)?.since;
        if (!vistos.has(id) && n.c > 0 && since && dayBR(since) >= p0.day) r += n.q * (n.p - n.c);
        continue;
      }
      const razao = n.q / o.q;
      if ((razao >= 1.4 || razao <= 0.7) && Math.abs(v1 - v0) <= 0.08 * v0) r += v1 - v0; // desdobramento ou grupamento
      else if (n.q > o.q) {
        const pago = n.c * n.q - o.c * o.q, por = pago / (n.q - o.q), ok = o.c > 0 && n.c > 0 && Math.abs(por / n.p - 1) <= 0.3;
        r += v1 - v0 - (ok ? pago : (n.q - o.q) * n.p);
      } else r += o.q * (n.p - o.p); // vendeu parte: saiu pelo preco do dia
    }
    for (const g of ["reserva", "rendafixa", "acoes", "fiis", "outro"] as const) {
      base += Math.max(0, v(a, g));
      const de = v(a, g) - (resto.a[g] ?? 0), d = v(b, g) - (resto.b[g] ?? 0) - de;
      if (!(de > 0.01)) continue;
      const titulo = !detalhe && temTitulo(g), caixa = g === "reserva" || g === "rendafixa";
      if ((titulo || g === "acoes" || g === "fiis") && b.day > (estimadoAte ?? "")) estimadoAte = b.day;
      const lim = caixa ? (titulo ? TITULO * raiz : CAIXA * dias) * de + 0.5 : MOVE[g]! * raiz * de;
      const sem = d - ligado(g, a.day, b.day);
      if (Math.abs(sem) <= lim && Math.abs(sem) <= Math.abs(d) + 0.01) r += sem; // ja descontado o aporte lancado
      else if (Math.abs(d) <= lim) r += d;
      else if (caixa) {
        // entrou ou saiu dinheiro: lancado com outra data, ou sem lancamento (ai o rendimento do dia e o do CDI)
        const perto = d - ligado(g, new Date(noon(a.day) - 3 * DIA).toISOString().slice(0, 10), new Date(noon(b.day) + 3 * DIA).toISOString().slice(0, 10));
        const conferido = itens.filter((k) => doGrupo.get(k.id) === g).flatMap((k) => k.checks ?? []).filter((k) => no(k.d) && Math.abs(k.bank - k.est) <= 0.02 * de).reduce((s, k) => s + k.bank - k.est, 0);
        r += Math.abs(perto) <= lim ? perto : de * (fin?.cdi.d.length ? cdiFactor(fin, a.day, 1, b.day) - 1 : 0) + conferido;
      }
    }
    r += prov.filter((g) => no(g.d)).reduce((s, g) => s + g.v, 0);
    // carteira em dolar: preco, movimento e variacao do cambio
    const w0 = W(a), dW = W(b) - w0;
    base += Math.max(0, w0);
    if (w0 > 0.01 || W(b) > 0.01) {
      if (comHist && comHist <= b.day) {
        for (const c of cart) {
          if (!no(c.dia)) continue;
          // a cotacao que a propria foto usou; se nao bater com a do Banco Central, vale a dele
          const bc = fxDe(c.dia), foto = c.dia === b.day && c.total > 0 ? W(b) / c.total : null;
          const cot = foto && (!bc || Math.abs(foto / bc - 1) <= 0.05) ? foto : bc ?? 0, m = movDia.get(c.dia);
          r += c.y * cot + (m?.r === "resultado" ? c.mov * cot : 0);
          if (m && !m.r) conf += c.mov * cot;
          cam -= (c.y + c.mov) * cot;
          if (!c.exato && (estimadoAte ?? "") < c.dia) estimadoAte = c.dia;
        }
        cam += dW;
        // o que nao cabe numa variacao do dolar e carteira que entrou ou saiu do cadastro
        if (!(w0 > 0) || Math.abs(cam) > 0.1 * raiz * w0) cam = 0;
      } else if (w0 > 0) {
        const f0 = dolarEm(fin, a.day), f1 = dolarEm(fin, b.day);
        cam = f0 && f1 ? w0 * (f1 / f0 - 1) : 0;
        const d = dW - cam;
        if (Math.abs(d) <= (0.0075 * w0 + 0.25 * v(a, "cripto")) * raiz) r += d;
        if (b.day > (estimadoAte ?? "")) estimadoAte = b.day;
      }
    }
    rendeu += r; cambio += cam; confirmar += conf;
    if (base > 0) { investiu = true; fator *= 1 + (r + cam) / base; fatorSem *= 1 + r / base; }
    const pulo = liq(b) - liq(a) - r - cam - conf;
    const lanc = contas.filter((g) => no(g.d) && (g.tipo === "receita") === (pulo > 0)).reduce((s, g) => s + g.v, 0);
    if (Math.abs(pulo) > Math.max(1000, 0.25 * Math.abs(liq(a)), lanc * 1.2) && Math.abs(pulo) > Math.abs(salto?.v ?? 0)) salto = { de: a.day, dia: b.day, v: pulo };
  }
  const ini = liq(p0), fim = liq(ult);
  return { de: p0.day, ate: ult.day, dias: diasEntre(p0.day, ult.day), ini, fim, rendeu, cambio, confirmar, guardou: fim - ini - rendeu - cambio - confirmar,
    ret: investiu ? fator - 1 : null, retSemDolar: investiu ? fatorSem - 1 : null, movs, carteira: pts.some((h) => W(h) > 0.01), estimadoAte, salto };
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
