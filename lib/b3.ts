import { plain } from "./gastos";
import type { FinItem } from "./types";
import type { Aba, Celula } from "./xlsx";

// Extrato da B3 (Area do Investidor): movimentacao (o que aconteceu) e posicao (quanto tem hoje, para a prova).
// A B3 nao publica o formato: as planilhas sao reconhecidas pelos titulos das colunas, e o que nao for entendido e mostrado, nunca chutado
export type OpTipo = "compra" | "venda" | "transf" | "desdobro" | "grupamento" | "bonificacao" | "fracao" | "atualizacao" | "amortizacao" | "resgate";
// q com sinal (+ entrou, - saiu); v = valor em R$ quando a planilha traz
export type Op = { k: string; d: string; t: OpTipo; q: number; v?: number };
export type ProvTipo = "dividendo" | "jcp" | "rendimento" | "reembolso" | "amortizacao";
// v = valor que caiu, como veio no extrato (JCP ja vem com o imposto descontado); estorno vem negativo
export type Prov = { k: string; d: string; t: ProvTipo; v: number; q?: number };
export type ProvDoc = {
  ops: Record<string, Op[]>; prov: Record<string, Prov[]>; nomes?: Record<string, string>;
  de?: string; ate?: string; // periodo coberto pelos extratos importados
  ultima?: Desfazer | null;
};
export type Desfazer = { at: number; ks: string[]; antes: FinItem[]; depois: FinItem[]; novos: string[]; de?: string; ate?: string };
export const PROV_VAZIO: ProvDoc = { ops: {}, prov: {} };

export type Leitura = {
  ops: Record<string, Op[]>; prov: Record<string, Prov[]>; nomes: Record<string, string>;
  posicao: Record<string, { q: number; emp: number }> | null; // null = nao veio a planilha de posicao
  fora: Record<string, number>; // deixadas de fora de proposito, por motivo
  naoEntendidas: { d: string; mov: string; prod: string }[];
  de: string; ate: string; linhas: number; temMov: boolean; avisos: string[];
};

const r2 = (v: number) => Math.round(v * 100) / 100;
const r8 = (v: number) => Math.round(v * 1e8) / 1e8;
export const ehZero = (v: number) => Math.abs(v) < 1e-6;
const num = (c: Celula | undefined): number | null => {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  let t = (c ?? "").replace(/[\sR$ ]/g, "").replace("−", "-");
  if (!t || t === "-") return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return Number.isFinite(Number(t)) ? Number(t) : null;
};
const data = (c: Celula | undefined): string | null => {
  if (typeof c === "number") return c > 20000 && c < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(c) * 86_400_000).toISOString().slice(0, 10) : null;
  const s = (c ?? "").trim();
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/) ?? s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const iso = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`;
  const dt = new Date(`${iso}T12:00:00Z`); // dia que nao existe (31/02) nao passa
  return Number.isFinite(dt.getTime()) && dt.toISOString().slice(0, 10) === iso ? iso : null;
};
// "ITSA4 - ITAUSA S.A." -> ITSA4 (o F do fracionario sai). null = Tesouro, CDB etc.; "direito" = direito ou recibo de subscricao
export function papel(prod: string): { tk: string; nome: string } | "direito" | null {
  const m = prod.trim().toUpperCase().match(/^([A-Z][A-Z0-9]{3})(\d{1,2})(F?)(?:\s*-\s*(.*))?$/);
  if (!m) return null;
  const n = Number(m[2]);
  if (!((n >= 3 && n <= 8) || n === 11 || (n >= 31 && n <= 39))) return "direito";
  return { tk: m[1] + m[2], nome: (m[4] ?? "").trim() };
}
// impressao curta da linha (a corretora entra na conta, mas nao fica gravada)
const hash = (s: string) => {
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 0x01000193); b = Math.imul(b + s.charCodeAt(i), 0x5bd1e995) ^ (b >>> 13); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};

// Acha a linha de titulos (nas 15 primeiras) que tem todas as colunas pedidas
function titulos(linhas: Celula[][], pede: string[]) {
  for (let i = 0; i < Math.min(15, linhas.length); i++) {
    const t = linhas[i].map((c) => plain(String(c ?? "")));
    if (pede.every((p) => t.includes(p))) return { i, col: (nome: string) => t.indexOf(nome) };
  }
  return null;
}

const OPS: Record<string, OpTipo> = {
  "transferencia - liquidacao": "compra", compra: "compra", venda: "venda", "compra / venda": "compra", "compra/venda": "compra",
  transferencia: "transf", "transferencia sem financeiro": "transf", "saida/entr. cust-transf s/fin": "transf",
  desdobro: "desdobro", grupamento: "grupamento", "bonificacao em ativos": "bonificacao", "fracao em ativos": "fracao", atualizacao: "atualizacao", resgate: "resgate",
};
const PROVS: Record<string, ProvTipo> = {
  dividendo: "dividendo", "juros sobre capital proprio": "jcp", rendimento: "rendimento", reembolso: "reembolso",
  amortizacao: "amortizacao", "restituicao de capital": "amortizacao",
};
const FORA: [RegExp, string][] = [
  [/ - transferido$/, "repetem outra linha (transferido)"],
  [/^emprestimo$/, "aluguel de ações"],
  [/^leilao de fracao$/, "leilão de fração"],
  [/subscricao|^cessao de direitos/, "direitos de subscrição"],
];

export function lerB3(abas: Aba[]): Leitura {
  const out: Leitura = { ops: {}, prov: {}, nomes: {}, posicao: null, fora: {}, naoEntendidas: [], de: "", ate: "", linhas: 0, temMov: false, avisos: [] };
  const conta = (m: string) => { out.fora[m] = (out.fora[m] ?? 0) + 1; };
  const jaFoi = new Set<string>(); // dois arquivos com o mesmo periodo
  for (const aba of abas) {
    const mov = titulos(aba.linhas, ["entrada/saida", "data", "movimentacao", "produto", "quantidade"]);
    if (mov) {
      out.temMov = true;
      const vistas: Record<string, number> = {};
      const cPu = mov.col("preco unitario"), cV = mov.col("valor da operacao"), cI = mov.col("instituicao");
      if (cPu < 0 || cV < 0) out.avisos.push("A planilha de movimentação veio sem as colunas de preço ou valor.");
      for (const l of aba.linhas.slice(mov.i + 1)) {
        const tx = (c: number) => (c < 0 ? "" : String(l[c] ?? "").trim());
        const rot = tx(mov.col("movimentacao")), prod = tx(mov.col("produto"));
        if (!rot && !prod) continue;
        out.linhas++;
        const d = data(l[mov.col("data")]);
        const es = plain(tx(mov.col("entrada/saida")));
        const sinal = es.startsWith("cred") ? 1 : es.startsWith("deb") ? -1 : 0;
        const q = num(l[mov.col("quantidade")]), pu = cPu < 0 ? null : num(l[cPu]), v = cV < 0 ? null : num(l[cV]);
        const pp = papel(prod);
        const key = plain(rot);
        if (pp === null) { conta("Tesouro e renda fixa"); continue; }
        if (pp === "direito") { conta("direitos de subscrição"); continue; }
        const motivo = FORA.find(([re]) => re.test(key));
        if (motivo) { conta(motivo[1]); continue; }
        const op = OPS[key], pv = PROVS[key];
        if (!d || !sinal || (!op && !pv)) { out.naoEntendidas.push({ d: d ?? tx(mov.col("data")), mov: rot, prod: pp.tk }); continue; }
        if (!out.de || d < out.de) out.de = d;
        if (d > out.ate) out.ate = d;
        if (pp.nome) out.nomes[pp.tk] = pp.nome;
        // linhas iguais no mesmo dia sao legitimas: a ordem da repeticao entra na impressao
        const base = [d, sinal, key, pp.tk, plain(tx(cI)), q ?? "", v ?? ""].join("|");
        vistas[base] = (vistas[base] ?? 0) + 1;
        const k = hash(`${base}|${vistas[base]}`);
        if (jaFoi.has(k)) continue;
        jaFoi.add(k);
        if (pv) {
          // os valores em branco nao viram zero calado
          if (v === null) { out.naoEntendidas.push({ d, mov: `${rot} sem valor`, prod: pp.tk }); continue; }
          (out.prov[pp.tk] ??= []).push({ k, d, t: pv, v: r2(v * sinal), ...(q !== null ? { q: r8(q) } : {}) });
          continue;
        }
        if (q === null && op !== "fracao") { out.naoEntendidas.push({ d, mov: `${rot} sem quantidade`, prod: pp.tk }); continue; }
        const t: OpTipo = op === "compra" || op === "venda" ? (sinal > 0 ? "compra" : "venda") : op!;
        const valor = v !== null ? v : pu !== null && q !== null ? pu * q : null;
        (out.ops[pp.tk] ??= []).push({ k, d, t, q: r8((q ?? 0) * sinal), ...(valor !== null ? { v: r2(valor) } : {}) });
      }
      continue;
    }
    const pos = titulos(aba.linhas, ["codigo de negociacao", "quantidade"]);
    if (pos && pos.col("data do negocio") >= 0) { out.avisos.push("Um dos arquivos é o extrato de negociação. Use o de movimentação, que traz também os dividendos."); continue; }
    if (pos) {
      out.posicao ??= {};
      const emprest = plain(aba.nome).includes("emprest");
      const cNat = pos.col("natureza");
      for (const l of aba.linhas.slice(pos.i + 1)) {
        const pp = papel(String(l[pos.col("codigo de negociacao")] ?? ""));
        const q = num(l[pos.col("quantidade")]);
        if (!pp || pp === "direito" || q === null) continue;
        const p = (out.posicao[pp.tk] ??= { q: 0, emp: 0 });
        if (!emprest) p.q = r8(p.q + q);
        else if (cNat < 0 || plain(String(l[cNat] ?? "")).startsWith("doa")) p.emp = r8(p.emp + q);
      }
      continue;
    }
    if (titulos(aba.linhas, ["pagamento", "tipo de evento"])) out.avisos.push("Um dos arquivos é o de proventos. Use o extrato de movimentação, que já traz os proventos.");
  }
  return out;
}

// Posicao, custo e data da compra a partir dos movimentos
export type Pos = {
  q: number; custo: number; avg: number | null; since: string | null;
  faltaHist: boolean; // saiu mais do que tinha: o comeco da historia nao esta no extrato
  semCusto: boolean; // entrou quantidade sem preco (transferencia de fora, atualizacao): nao da para saber o preco medio
  aprox: boolean; // bonificacao entra com custo zero no extrato: preco medio aproximado
};
export function posicaoDe(ops: Op[], prov: Prov[] = []): Pos {
  type X = { d: string; o: number; f: () => void };
  let q = 0, custo = 0, since: string | null = null, faltaHist = false, semCusto = false, aprox = false;
  const alugadas: number[] = []; // saidas de aluguel (a liquidacao sai sem preco e volta depois na mesma quantidade)
  const entra = (d: string, n: number, c: number | null) => { if (ehZero(q)) since = d; q += n; if (c === null) semCusto = true; else custo += c; };
  const sai = (n: number) => {
    if (n > q + 1e-6) { faltaHist = true; q = 0; custo = 0; }
    else { custo = q > 0 ? custo * (1 - n / q) : 0; q -= n; }
    if (ehZero(q)) { q = 0; custo = 0; since = null; semCusto = false; aprox = false; }
  };
  const ev: X[] = [];
  const porDia: Record<string, Op[]> = {};
  for (const o of ops) (porDia[o.d] ??= []).push(o);
  for (const [d, lista] of Object.entries(porDia)) {
    // no mesmo dia: entradas antes das saidas. Grupamento e atualizacao olham o total do dia
    const de = (t: OpTipo) => lista.filter((o) => o.t === t);
    const tot = (t: OpTipo) => de(t).reduce((s, o) => s + o.q, 0);
    const grup = de("grupamento").length > 0;
    const transf = tot("transf"); // corretora para corretora se anula
    if (transf > 1e-6) ev.push({ d, o: 1, f: () => entra(d, transf, null) });
    for (const o of de("compra")) ev.push({ d, o: 1, f: () => {
      const i = alugadas.findIndex((x) => Math.abs(x - o.q) < 1e-6);
      if (i >= 0) { alugadas.splice(i, 1); return; } // voltou do aluguel
      entra(d, o.q, o.v ?? null);
    } });
    for (const o of de("bonificacao")) ev.push({ d, o: 2, f: () => { if (o.q > 0) { if (!o.v) aprox = true; entra(d, o.q, o.v ?? 0); } else sai(-o.q); } });
    if (grup) { // o credito do grupamento (com o do desdobro no mesmo dia, se houver) e a quantidade que ficou
      const fica = de("grupamento").filter((o) => o.q > 0).reduce((s, o) => s + o.q, 0) + de("desdobro").filter((o) => o.q > 0).reduce((s, o) => s + o.q, 0);
      if (fica > 0) ev.push({ d, o: 2, f: () => { if (ehZero(q)) { faltaHist = true; since = d; } q = fica; } });
    } else for (const o of de("desdobro")) ev.push({ d, o: 2, f: () => { if (ehZero(q)) { faltaHist = true; since = d; } q += o.q; } });
    const atu = tot("atualizacao");
    if (!ehZero(atu)) ev.push({ d, o: 3, f: () => {
      if (Math.abs(atu - q) < 1e-6) return; // so repete a posicao
      if (atu > 0) entra(d, atu, null); else sai(-atu);
    } });
    for (const o of de("venda")) ev.push({ d, o: 4, f: () => {
      if (o.v === undefined) { alugadas.push(-o.q); return; } // saida sem preco = aluguel, nao e venda
      sai(-o.q);
    } });
    if (transf < -1e-6) ev.push({ d, o: 4, f: () => sai(-transf) });
    for (const o of de("resgate")) ev.push({ d, o: 4, f: () => sai(Math.abs(o.q)) });
    for (const o of de("fracao")) ev.push({ d, o: 5, f: () => { const n = ehZero(o.q) ? q - Math.floor(q + 1e-6) : Math.abs(o.q); if (n > 1e-9) sai(n); } });
  }
  for (const p of prov) if (p.t === "amortizacao") ev.push({ d: p.d, o: 6, f: () => { custo = Math.max(0, custo - p.v); } });
  ev.sort((a, b) => a.d.localeCompare(b.d) || a.o - b.o);
  for (const x of ev) x.f();
  q = r8(q);
  return { q, custo: r2(custo), avg: q > 0 && custo > 0 && !faltaHist && !semCusto ? Math.round((custo / q) * 1e4) / 1e4 : null, since, faltaHist, semCusto, aprox };
}

// Junta o que ja estava gravado com o arquivo novo, sem repetir
export function juntar(atual: ProvDoc, lido: Leitura) {
  const ks: string[] = [];
  let repetidas = 0;
  const mescla = <T extends { k: string; d: string }>(a: Record<string, T[]>, b: Record<string, T[]>) => {
    const out: Record<string, T[]> = { ...a };
    for (const [tk, l] of Object.entries(b)) {
      const tem = new Set((a[tk] ?? []).map((x) => x.k));
      const nov = l.filter((x) => !tem.has(x.k));
      repetidas += l.length - nov.length;
      ks.push(...nov.map((x) => x.k));
      if (nov.length) out[tk] = [...(a[tk] ?? []), ...nov].sort((x, y) => x.d.localeCompare(y.d));
    }
    return out;
  };
  const ops = mescla(atual.ops, lido.ops), prov = mescla(atual.prov, lido.prov);
  const de = [atual.de, lido.de].filter(Boolean).sort()[0] ?? "", ate = [atual.ate, lido.ate].filter(Boolean).sort().at(-1) ?? "";
  return { doc: { ...atual, ops, prov, nomes: { ...(atual.nomes ?? {}), ...lido.nomes }, de, ate } as ProvDoc, ks, repetidas };
}

// Prova: quantidade calculada x posicao na B3
export type Prova = { tk: string; calc: number; b3: number | null; ok: boolean | null; pos: Pos };
export function provar(doc: ProvDoc, posicao: Leitura["posicao"]): Prova[] {
  const tks = new Set([...Object.keys(doc.ops), ...Object.keys(posicao ?? {})]);
  return [...tks].sort().map((tk) => {
    const pos = posicaoDe(doc.ops[tk] ?? [], doc.prov[tk] ?? []);
    const p = posicao ? posicao[tk] ?? { q: 0, emp: 0 } : null;
    const ok = p ? Math.abs(p.q - pos.q) < 1e-6 || Math.abs(p.q + p.emp - pos.q) < 1e-6 : null;
    return { tk, calc: pos.q, b3: p ? (ok ? pos.q : p.q) : null, ok, pos };
  }).filter((x) => x.calc > 0 || (x.b3 ?? 0) > 0);
}

// O que mudaria na carteira. A resposta de cada pergunta e da pessoa
export type PergB3 = { tk: string; kind: "nova" | "muda" | "zerou" | "varias"; item?: FinItem; q: number; avg: number | null; since: string | null; certo: boolean };
export type RespB3 = "b3" | "meu";
export function perguntas(prova: Prova[], items: FinItem[], doc: ProvDoc, temPos: boolean): PergB3[] {
  const out: PergB3[] = [];
  const acoes = items.filter((i) => i.kind === "acao" && i.ticker);
  const porTk = (tk: string) => acoes.filter((i) => i.ticker!.toUpperCase() === tk);
  for (const p of prova) {
    const q = p.b3 ?? p.calc;
    if (!(q > 0)) continue;
    const certo = p.ok !== false && !p.pos.faltaHist;
    // quantidade que nao bate: o preco medio do extrato nao serve
    const avg = certo ? p.pos.avg : null, since = certo ? p.pos.since : null;
    const meus = porTk(p.tk);
    if (!meus.length) out.push({ tk: p.tk, kind: "nova", q, avg, since, certo });
    else if (meus.length > 1) out.push({ tk: p.tk, kind: "varias", q, avg, since, certo, item: meus[0] });
    else {
      const m = meus[0];
      const mudou = Math.abs((m.qty ?? 0) - q) > 1e-6 || (avg !== null && Math.abs((m.avg ?? 0) - avg) >= 0.005) || (since !== null && dia(m.since) !== since);
      if (mudou) out.push({ tk: p.tk, kind: "muda", item: m, q, avg, since, certo });
    }
  }
  // cadastrada aqui, com movimento no extrato, e zerada
  for (const m of acoes) {
    const tk = m.ticker!.toUpperCase();
    if (!doc.ops[tk]?.length || prova.some((p) => p.tk === tk)) continue;
    if (porTk(tk).length === 1) out.push({ tk, kind: "zerou", item: m, q: 0, avg: null, since: null, certo: temPos });
  }
  return out;
}
const dia = (t?: number) => (t ? new Date(t - 3 * 3_600_000).toISOString().slice(0, 10) : null);
const ms = (d: string) => Date.parse(`${d}T12:00:00-03:00`);
// resposta mais provavel: o extrato, quando a prova bate; sem certeza, o que a pessoa tinha
export const sugestaoB3 = (p: PergB3): RespB3 => (p.kind === "nova" ? "b3" : p.kind === "varias" || !p.certo ? "meu" : "b3");

export function aplicarB3(atual: ProvDoc, lido: Leitura, items: FinItem[], pergs: PergB3[], resp: Record<string, RespB3>, newId: () => string, now = Date.now()) {
  const { doc, ks } = juntar(atual, lido);
  const antes: FinItem[] = [], depois: FinItem[] = [], novos: string[] = [];
  let list = [...items];
  for (const p of pergs) {
    if ((resp[p.tk] ?? sugestaoB3(p)) !== "b3" || p.kind === "varias") continue;
    if (p.kind === "nova") {
      const it: FinItem = { id: newId(), kind: "acao", name: p.tk, ticker: p.tk, qty: p.q, ...(p.avg ? { avg: p.avg } : {}), ...(p.since ? { since: ms(p.since) } : {}) };
      list.push(it); novos.push(it.id); depois.push(it);
    } else if (p.kind === "zerou") {
      antes.push(p.item!); list = list.filter((x) => x.id !== p.item!.id);
    } else {
      const it: FinItem = { ...p.item!, qty: p.q, ...(p.avg ? { avg: p.avg } : {}), ...(p.since ? { since: ms(p.since) } : {}) };
      antes.push(p.item!); depois.push(it); list = list.map((x) => (x.id === it.id ? it : x));
    }
  }
  const ultima: Desfazer = { at: now, ks, antes, depois, novos, ...(atual.de ? { de: atual.de } : {}), ...(atual.ate ? { ate: atual.ate } : {}) };
  return { doc: { ...doc, ultima } as ProvDoc, items: list, novos: novos.length, mudou: antes.length };
}

// Desfaz a ultima importacao. Investimento que a pessoa alterou depois fica como esta
const igual = (a?: FinItem, b?: FinItem) => !!a && !!b && a.qty === b.qty && a.avg === b.avg && a.since === b.since && a.ticker === b.ticker;
export function desfazerB3(doc: ProvDoc, items: FinItem[]) {
  const u = doc.ultima;
  if (!u) return null;
  const ks = new Set(u.ks);
  const limpa = <T extends { k: string }>(o: Record<string, T[]>) => Object.fromEntries(Object.entries(o).map(([tk, l]) => [tk, l.filter((x) => !ks.has(x.k))] as const).filter(([, l]) => l.length));
  const pos = new Map(u.depois.map((x) => [x.id, x]));
  let mantidos = 0;
  let list = items.filter((x) => {
    if (!u.novos.includes(x.id)) return true;
    if (igual(x, pos.get(x.id))) return false;
    mantidos++; return true;
  });
  for (const a of u.antes) {
    const atual = list.find((x) => x.id === a.id);
    if (!atual) { if (!pos.has(a.id)) list = [...list, a]; continue; } // removida por ter zerado: volta. Alterada e removida depois pela pessoa: nao volta
    if (igual(atual, pos.get(a.id))) list = list.map((x) => (x.id === a.id ? a : x)); else mantidos++;
  }
  const { de: _d, ate: _a, ultima: _u, ...resto } = doc;
  return { doc: { ...resto, ops: limpa(doc.ops), prov: limpa(doc.prov), ...(u.de ? { de: u.de } : {}), ...(u.ate ? { ate: u.ate } : {}), ultima: null } as ProvDoc, items: list, mantidos };
}

// Recebido nos ultimos 365 dias, pelo extrato (sem amortizacao, que devolve o proprio dinheiro)
export function recebidoB3(doc: ProvDoc, hoje: string) {
  const de = new Date(Date.parse(`${hoje}T12:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  const l = Object.values(doc.prov).flat().filter((p) => p.t !== "amortizacao" && p.d > de && p.d <= hoje);
  return { total: r2(l.reduce((s, p) => s + p.v, 0)), n: l.length };
}
