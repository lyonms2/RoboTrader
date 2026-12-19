// Dados ficticios para a pagina de demonstracao (so em desenvolvimento). Nada aqui e de ninguem
import type { Corte, Perene, PerenesDoc } from "@/lib/perenes";
import type { ProvDoc } from "@/lib/b3";
import type { BaseCvm } from "@/lib/empresas";
import type { NetWorthDoc } from "@/lib/patrimonio";
import { DEFAULT_CONFIG, type FinanceDoc, type WalletDoc } from "@/lib/types";
import { EMPTY_SETUP, addMonths, monthOf, todayBR, type GastosSetup, type MonthDoc } from "@/lib/gastos";
import type { Demo } from "../Dashboard";
import { demoRobo } from "./robo";

const ENDERECO_DEMO = `0x${"1".repeat(40)}`; // ficticio
// kind: normal; apertado (atrasos e sobra negativa); novo (quase sem dados)
export function sampleDemo(member: boolean, kind: "normal" | "apertado" | "novo" = "normal"): Demo {
  const t = todayBR();
  const m = monthOf(t);
  const prev = addMonths(m, -1);
  const d = (mm: string, day: number) => `${mm}-${String(day).padStart(2, "0")}`;
  const old = (mm: string, k: string): MonthDoc => ({ items: [
    { id: `${k}1`, d: d(mm, 5), desc: "Salario", v: 5200, tipo: "receita", cat: "Salario", io: "in" },
    { id: `${k}2`, d: d(mm, 10), desc: "Aluguel", v: 1200, tipo: "gasto", cat: "Moradia" },
    { id: `${k}3`, d: d(mm, 12), desc: "Supermercado", v: 1640, tipo: "gasto", cat: "Mercado" },
    { id: `${k}4`, d: d(mm, 15), desc: "Conta de luz", v: 128, tipo: "gasto", cat: "Contas (luz, agua, internet)" },
    { id: `${k}5`, d: d(mm, 15), desc: "Emprestimo pessoal", v: 480, tipo: "gasto", cat: "Emprestimos" },
    { id: `${k}6`, d: d(mm, 20), desc: "Farmacia e outros", v: kind === "apertado" ? 2100 : 1400, tipo: "gasto", cat: "Saude" },
  ] });
  const months: Record<string, MonthDoc> = kind === "novo" ? {} : {
    [addMonths(m, -3)]: old(addMonths(m, -3), "x"),
    [addMonths(m, -2)]: old(addMonths(m, -2), "y"),
    [prev]: { items: [
      { id: "p1", d: d(prev, 5), desc: "Salario", v: 5200, tipo: "receita", cat: "Salario", io: "in" },
      ...(kind === "apertado" ? [{ id: "p9", d: d(prev, 22), desc: "Conserto", v: 3600, tipo: "gasto" as const, cat: "Transporte" }, { id: "p10", d: d(prev, 20), desc: "Presente", v: 60, tipo: "gasto" as const, cat: "Compras", card: "c1" }] : []),
      { id: "p2", d: d(prev, 10), desc: "Aluguel", v: 1200, tipo: "gasto", cat: "Moradia" },
      { id: "p3", d: d(prev, 12), desc: "Supermercado", v: 640, tipo: "gasto", cat: "Mercado" },
      { id: "p4", d: d(prev, 15), desc: "Conta de luz", v: 132.4, tipo: "gasto", cat: "Contas (luz, agua, internet)" },
    ] },
    [m]: { items: [
      { id: "a1", d: d(m, 5), desc: "Salario", v: 5200, tipo: "receita", cat: "Salario", io: "in" },
      { id: "a2", d: d(m, 8), desc: "Pix aluguel", v: 1200, tipo: "gasto", cat: "Pix e transferencias" },
      { id: "a3", d: d(m, 10), desc: "Farmacia", v: 106, tipo: "gasto", cat: "Saude" },
      { id: "a4", d: d(m, 10), desc: "PAGAMENTO LUZ 123", v: 128.9, tipo: "gasto", cat: "Contas (luz, agua, internet)" },
      { id: "a5", d: d(m, 12), desc: "Supermercado", v: 356.24, tipo: "gasto", cat: "Mercado" },
      { id: "a6", d: d(m, 14), desc: "Loja de roupas", v: 140, tipo: "gasto", cat: "Compras", card: "c1", parc: [1, 3] },
      { id: "a7", d: d(m, 16), desc: "Restaurante", v: 86.5, tipo: "gasto", cat: "Alimentacao", card: "c1" },
    ] },
  };
  const setup: GastosSetup = {
    ...EMPTY_SETUP,
    cards: [{ id: "c1", name: "Cartão A", closeDay: 1, dueDay: 10, budget: 800 }, { id: "c2", name: "Cartão B", closeDay: 20, dueDay: 28 }],
    fixos: [
      { id: "f1", desc: "Aluguel", v: 1200, cat: "Moradia", dia: 10 },
      { id: "f2", desc: "Luz", v: 130, cat: "Contas (luz, agua, internet)", dia: 15, varia: true },
      { id: "f3", desc: "Academia", v: 107, cat: "Saude", dia: Math.min(28, Number(t.slice(8, 10)) + 1) },
      { id: "f4", desc: "Aluguel recebido", v: 900, cat: "Renda extra", dia: 28, entrada: true },
    ],
    budgets: { Moradia: 1300, Mercado: 900, Compras: 400 },
    loans: [{ id: "l1", name: "Empréstimo pessoal", parcela: 480, n: 24, first: addMonths(m, -6), dueDay: 15, paidBefore: 5 }],
    recvs: [{ id: "r1", name: "Pessoa A", kind: "emprestei", parcela: 200, n: 5, first: addMonths(m, -1), dueDay: 20, gotBefore: 1 }],
  };
  if (kind !== "novo") {
    const nxt = addMonths(m, 2);
    setup.accounts = [{ id: "c", name: "Conta", balance: kind === "apertado" ? 300 : 1420, at: t }];
    setup.goals = [{ id: "g1", name: "Viagem", target: 6000, saved: 500, by: addMonths(m, 8) }];
    setup.fixos.push({ id: "f5", desc: "IPVA", v: 2900, cat: "Impostos e tarifas", dia: 10, once: true, start: nxt, end: nxt, due: d(nxt, 10) });
    if (kind === "apertado") setup.fixos.push({ id: "f7", desc: "Vale Alimentação", v: 800, cat: "Outras entradas", dia: 5, entrada: true }, { id: "f6", desc: "Boleto do curso", v: 340, cat: "Educacao", dia: 12, once: true, start: prev, end: prev, due: d(prev, 12) });
  } else Object.assign(setup, { fixos: [], loans: [], recvs: [], budgets: {}, cards: [] });
  // papeis ficticios (so na demo do dono): um com ano fora do padrao, um comum e um sem data da compra
  const ha = (dias: number) => Date.now() - dias * 86_400_000;
  const papelDemo = !member && kind === "normal";
  const papeis = [
    { id: "a1", kind: "acao" as const, name: "ENMO3", ticker: "ENMO3", qty: 240, avg: 20.9, since: ha(700) },
    { id: "a2", kind: "acao" as const, name: "BAMO4", ticker: "BAMO4", qty: 300, avg: 11.2, since: ha(900) },
    { id: "a3", kind: "acao" as const, name: "FIMO11", ticker: "FIMO11", qty: 30, avg: 95.5 },
  ];
  const serie = (cada: number, n: number, v: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ t: ha(20 + i * cada), v: v(i) })).reverse();
  const cot = (name: string, price: number, type: "acao" | "fii", divs: { t: number; v: number }[]) => ({ name, price, change: null, type, at: Date.now(), divs, src: "dados fictícios" });
  const uteis = Array.from({ length: 1000 }, (_, i) => new Date(ha(1000 - i))).filter((x) => x.getUTCDay() % 6).map((x) => x.toISOString().slice(0, 10));
  const finance: FinanceDoc | null = !papelDemo ? null : { at: Date.now(), usdbrl: 5.6, ipca12m: 0.048, ipcaRef: null,
    cdi: { d: uteis, v: uteis.map(() => 0.051) }, usd: { d: uteis, v: uteis.map((_, i) => 5.35 + (0.25 * i) / uteis.length) }, tesouro: null, errors: [], quotes: {
    ENMO3: cot("Energia Modelo", 27.1, "acao", serie(91, 16, (i) => (i === 1 ? 2.1 : 0.45))),
    BAMO4: cot("Banco Modelo", 12.4, "acao", serie(30, 50, () => 0.088)),
    FIMO11: cot("Fundo Modelo", 95.9, "fii", serie(30, 50, () => 0.77)),
  } };
  // extrato ficticio: ENMO3 e BAMO4 (e uma que ja foi vendida); FIMO11 fica sem extrato
  const diaHa = (n: number) => new Date(ha(n)).toISOString().slice(0, 10);
  const demoProv: ProvDoc = {
    ops: { ENMO3: [{ k: "1", d: diaHa(700), t: "compra", q: 240, v: 5016 }], BAMO4: [{ k: "2", d: diaHa(900), t: "compra", q: 300, v: 3360 }] },
    prov: {
      ENMO3: ([[10, 139.2, "dividendo"], [100, 112.8, "jcp"], [190, 108, "dividendo"], [280, 102, "dividendo"], [380, 96, "dividendo"]] as const).map(([n, v, t]) => ({ k: `e${n}`, d: diaHa(n), v, t, q: 240 })),
      BAMO4: Array.from({ length: 20 }, (_, i) => ({ k: `b${i}`, d: diaHa(12 + i * 30), v: 26.5, t: "jcp" as const, q: 300 })),
      VEMO3: [{ k: "v", d: diaHa(250), v: 40, t: "dividendo" as const, q: 50 }],
    },
    nomes: { VEMO3: "Vendida Modelo" }, de: diaHa(900), ate: diaHa(10),
    ultima: { at: ha(5), ks: ["e10"], antes: [], depois: [], novos: [] },
  };
  const ano0 = Number(t.slice(0, 4)) - 1;
  const serieCvm = (l: [number, number, number, number | null][]) => Object.fromEntries(l.map((v, i) => [String(ano0 - l.length + 1 + i), v]));
  const demoCvm: BaseCvm = { gerado: t, fonte: "dados fictícios", licenca: "demonstração", empresas: [
    { n: "Energia Modelo", s: "Energia Elétrica", tk: ["ENMO3"], a: serieCvm([[300, 560, 800, 1900], [390, 600, 850, 2000], [410, 690, 900, 2100], [430, 705, 1010, 2300], [445, 700, 1080, 2400], [460, 710, 1100, 2500], [980, 720, 1140, 2600]]) },
    { n: "Banco Modelo", s: "Bancos", f: 1, tk: ["BAMO4"], a: serieCvm([[200, 410, 0, null], [100, 300, 0, null], [210, 430, 0, null], [220, 450, 0, null], [230, 480, 0, null]]) },
  ] };
  if (typeof window !== "undefined") (window as { demoCvm?: BaseCvm }).demoCvm = demoCvm;
  // filtro de acoes perenes (so o dono), com papeis e numeros inventados
  const pn = (tk: string, vol: number, cortes: Corte[] = [], x: Partial<Perene> = {}): Perene => ({ t: tk, vol, v60: vol, liq: 40, pay: 0.6, inst: 0.2, div: 0.5, tri: 100, pagou: 4, cortes, dpa: 1.2, dys: [0.04 + vol / 10, 0.06, 0.05], ...x });
  const demoPer: PerenesDoc = { gerado: t, precos: t, trimestre: `${ano0}-09-30`, exercicio: ano0, corteInst: 1.2, corteDiv: 1.5, liqMin: 13, revisao: { data: `${ano0}-12-01`, papeis: ["PRMA3", "ENMO3", "PRMB4", "PRMC3", "PRMD3", "PRME3", "PRMF3", "PRMG4", "PRMH3", "PRMI3"] },
    lista: [...["PRMA3", "ENMO3", "PRMB4", "PRMC3", "PRMD3", "PRME3", "PRMF3", "PRMG4", "PRMJ3", "PRMH3", "PRMI3", "PRMK3"].map((x, i) => pn(x, 0.2 + i * 0.01, [], i === 2 ? { v60: 0.08 } : i === 4 ? { dys: [0.18, 0.07, 0.08] } : {})), pn("PRCA3", 0.21, ["divida"], { div: 1.7 }), pn("PRCB3", 0.3, ["prejuizo", "payout"], { tri: -40, pay: 0.1 }), pn("PRCC3", 0.4, ["provento"], { pagou: 3 })],
    teste: { de: `${ano0 - 4}-12-01`, ate: t, seisDe: `${ano0 - 2}-12-01`, giro: 0.5, prov: [0.055, 0.06, 0.072, 0.068].map((v, i) => ({ a: ano0 - 3 + i, v, n: 10 })), resumo: { perenes: { aa: 0.1, seis: 0.08, mes: -0.1, queda: -0.2 }, ibovespa: { aa: 0.07, seis: 0.06, mes: -0.2, queda: -0.35 }, cdi: { aa: 0.1, seis: 0.11, mes: 0.002, queda: 0 } },
      anos: [0.12, -0.05, 0.2, 0.06].map((v, i) => ({ a: ano0 - 3 + i, perenes: v, ibovespa: v - 0.03, cdi: 0.1 })), meses: Array.from({ length: 48 }, (_, i) => ({ m: `${ano0 - 3 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, perenes: 1.008 ** i * (1 + 0.05 * Math.sin(i / 3)), ibovespa: 1.006 ** i * (1 + 0.1 * Math.sin(i / 3)), cdi: 1.008 ** i })) } };
  if (typeof window !== "undefined") (window as { demoPerenes?: PerenesDoc }).demoPerenes = papelDemo ? demoPer : undefined;
  if (typeof window !== "undefined") (window as { demoProv?: ProvDoc }).demoProv = papelDemo ? demoProv : undefined;
  const cfg = { ...DEFAULT_CONFIG, finance: kind === "novo" ? [] : [
    { id: "i1", kind: "caixa" as const, name: "Cofrinho", balance: kind === "apertado" ? 1800 : 6100, balanceAt: Date.now() - 40 * 86_400_000, cdiPct: 100, reserva: true },
    { id: "i2", kind: "outro" as const, name: "Previdência", value: 3200 },
    ...(papelDemo ? papeis : []),
    { id: "b1", kind: "bem" as const, name: "Carro", value: 38000, bemType: "veiculo" as const },
  ] };
  // robo de exemplo (sinais calculados pela regra sobre precos inventados), com posicoes para o painel do dono
  const cfgRobo = { ...cfg, ...(papelDemo ? { wallets: [ENDERECO_DEMO] } : {}), capitalUsdt: 3000, positions: { BTCUSDT: 0.02, ETHUSDT: 0, SOLUSDT: 6 }, avgPrice: { BTCUSDT: 31000, SOLUSDT: 38 } };
  const robo = kind === "novo" ? { latest: [], trades: [], fichas: null } : demoRobo(cfgRobo);
  // carteira cripto ficticia (dono), com um dia de leitura errada no historico: o grafico deixa esse dia fora da linha
  const usd = (v: number) => ({ stable: v - 25, BTC: 20, ETH: 5, SOL: 0, outro: 0 });
  const carteira: WalletDoc | null = !papelDemo ? null : {
    address: ENDERECO_DEMO, at: Date.now(), total: 1778, lighter: null, errors: [], salto: { total: 7061, at: ha(0), de: 1778, mudou: [{ nome: "USDC (Protocolo A, arbitrum, deposit)", de: 1753, para: 7036, qDe: 1753, qPara: 1753 }] }, items: [
      { app: "Protocolo A", chain: "arbitrum", type: "deposit", symbol: "USDC", name: "USDC", qty: 1753, value: 1753, cls: "stable", maturity: null },
      { app: "Carteira", chain: "arbitrum", type: "wallet", symbol: "WBTC", name: "WBTC", qty: 0.0004, value: 20, cls: "BTC", maturity: null },
      { app: "Carteira", chain: "arbitrum", type: "wallet", symbol: "ETH", name: "ETH", qty: 0.003, value: 5, cls: "ETH", maturity: null },
    ] };
  const totais = Array.from({ length: 75 }, (_, i) => (i === 73 ? 7061 : (i < 44 ? 1580 : 1745) + i * 0.45)); // 45o dia: entraram US$ 165, para a tela perguntar
  const DIAS = 75; // patrimonio: 75 dias, com um dia de leitura errada da carteira
  const histCarteira = !papelDemo ? [] : totais.map((v, i) => ({ t: ha(DIAS - 1 - i), total: v, byClass: usd(v), addr: ENDERECO_DEMO, ...(i > 59 ? { q: { USDC: [v - 25, v - 25] as [number, number], WBTC: [0.0004, 20] as [number, number], ETH: [0.003, 5] as [number, number] } } : {}) }));
  const nwHist: NetWorthDoc[] = !papelDemo ? [] : Array.from({ length: DIAS }, (_, i) => {
    const k = i / (DIAS - 1), v = totais[i], fx = 5.45 + 0.15 * k, n = ha(DIAS - 1 - i);
    const byGroup = { reserva: 5960 + 260 * k, conta: 700 + 360 * Math.floor(i / 25), rendafixa: 0, acoes: 9900 + 324 * k + 60 * Math.sin(i / 4), fiis: 2840 + 37 * k, outro: 3200, bens: 38000, cripto: 25 * fx, dolar: (v - 25) * fx };
    const bens = Object.values(byGroup).reduce((a, b) => a + b, 0), dividas = 9600 - 480 * Math.floor(i / 30);
    return { t: n, day: new Date(n - 3 * 3_600_000).toISOString().slice(0, 10), bens, dividas, net: bens - dividas, byGroup };
  });
  // day trade no papel: numeros inventados
  const d0 = Math.floor(Date.now() / 86_400_000) * 86_400_000;
  const opDt = (n: number, symbol: string, entrada: number, ret: number | null, motivo: "dia" | "stop" | null = ret === null ? null : "dia") => ({ symbol, dia: d0 - n * 86_400_000, forca: 0.051, normal: 0.041, entrada, saida: ret === null ? null : entrada * (1 + ret + 0.001), motivo, ret });
  const daytrade = kind === "novo" ? null : { at: Date.now() - 600_000, ops: [opDt(0, "ETHUSDT", 1503.5, null), opDt(6, "SOLUSDT", 59.4, 0.029), opDt(6, "ETHUSDT", 1408.2, 0.016), opDt(19, "BTCUSDT", 83624, -0.006), opDt(33, "SOLUSDT", 63.1, -0.1014, "stop"), opDt(40, "ETHUSDT", 1322.6, 0.043)],
    hoje: [{ symbol: "BTCUSDT", dia: d0, forca: 0.029, normal: 0.045, preco: 47100, estado: "fora" as const }, { symbol: "ETHUSDT", dia: d0, forca: 0.05, normal: 0.042, preco: 1512.3, estado: "comprado" as const }, { symbol: "SOLUSDT", dia: d0, forca: -0.012, normal: 0.044, preco: 57.02, estado: "fora" as const }] };
  const h0 = Math.floor(Date.now() / 14_400_000) * 14_400_000;
  const op4 = (n: number, velas: number, symbol: string, entrada: number, ret: number | null, mao = 1) => ({ symbol, t: h0 - n * 14_400_000, entrada, mao, fim: ret === null ? null : h0 - (n - velas) * 14_400_000, saida: ret === null ? null : entrada * (1 + ret + 0.001), ret });
  const quatro = kind === "novo" ? null : { at: Date.now() - 600_000, ops: [op4(7, 0, "ETHUSDT", 1466.2, null), op4(40, 12, "SOLUSDT", 58.1, -0.021, 0.92), op4(66, 31, "BTCUSDT", 44120, 0.067), op4(90, 9, "ETHUSDT", 1391.4, -0.018), op4(121, 15, "SOLUSDT", 55.3, -0.034, 0.88)],
    agora: [{ symbol: "BTCUSDT", t: h0, preco: 47100, media: 46210, gatilho: 47480, longa: 45300, estado: "fora" as const }, { symbol: "ETHUSDT", t: h0, preco: 1512.3, media: 1471.8, gatilho: 1508.4, longa: 1402.5, estado: "comprado" as const }, { symbol: "SOLUSDT", t: h0, preco: 57.02, media: 57.9, gatilho: 59.6, longa: 61.35, estado: "fora" as const }] };
  return {
    cfg: kind === "novo" ? cfg : cfgRobo, latest: robo.latest, trades: robo.trades.map((x, i) => ({ ...x, id: `d${i}` })), wallet: carteira, walletHistory: histCarteira, nwHist, fichas: robo.fichas, daytrade, quatro, months, setup, finance,
    ...(member ? { member: true, until: Date.now() + 4 * 86_400_000 } : {}),
  };
}
