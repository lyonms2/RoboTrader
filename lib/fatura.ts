import {
  addMonths, cardStatus, categorize, closeDateOf, dayIn, descKey, fatOf, faturaMonth, isCardCredit, monthOf, plain, subCharges, subValue, todayBR,
  type Card, type CardSub, type FatImport, type Gasto, type GastosSetup, type MonthDoc, type Raw,
} from "./gastos";

// Importar a fatura do cartao. Cada banco desenha de um jeito: aqui tudo vira a mesma lista e a prova e a soma igual ao total
// do banco. Calculo puro: le, confere, acha o que coincide com o que ja existe e devolve o que gravar (e como desfazer)

export type LinhaTipo = "compra" | "credito" | "encargo" | "pagamento"; // credito = estorno; pagamento = fatura anterior paga
export type Linha = { d: string; desc: string; v: number; tipo: LinhaTipo; parc?: [number, number]; n: number }; // v sempre positivo; n = ordem no arquivo
export type Fatura = { linhas: Linha[]; total: number | null; venc: string | null; banco: string | null; duvidas: string[] };

const cents = (v: number) => Math.round(v * 100) / 100;
const dias = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;

// ---------- leitura das linhas ----------
const RE_PAG = /^(pagamento|pagto|pgto)s?\b(?!.*(conta|boleto))|pagamento (recebido|efetuado|de fatura|da fatura|on ?line|via|em \d)|obrigado pelo pagamento|credito de pagamento/;
const RE_ENC = /\biof\b|\bjuros\b|\bmulta\b|anuidade|\bencargos?\b|\btarifa|mora\b|seguro (cartao|fatura)/;
// "Parcela 3/10", "PARC 03/10", "3 de 10", "(03/10)" ou "03/10" no fim. Devolve a descricao sem esse pedaco
export function parcela(desc: string): { desc: string; parc?: [number, number] } {
  const tries = [/[-–(\s]*\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\)?/i, /[-–(\s]+(\d{1,2})\s+de\s+(\d{1,2})\)?\s*$/i, /[-–(\s]+(\d{1,2})\s*\/\s*(\d{1,2})\)?\s*$/];
  for (const re of tries) {
    const m = desc.match(re);
    if (!m) continue;
    const k = Number(m[1]), n = Number(m[2]);
    if (k >= 1 && n >= 2 && n <= 60 && k <= n) return { desc: desc.replace(m[0], " ").replace(/\s+/g, " ").replace(/[\s\-–(]+$/, "").trim() || desc, parc: [k, n] };
  }
  return { desc };
}
export const ehPagamento = (desc: string) => RE_PAG.test(plain(desc));
export function tipoLinha(desc: string, entrou: boolean): LinhaTipo {
  const d = plain(desc);
  if (entrou && RE_PAG.test(d)) return "pagamento";
  if (entrou) return "credito";
  return RE_ENC.test(d) ? "encargo" : "compra";
}
// OFX e CSV: valor negativo = compra (parseOFX/parseCSV ja entregam assim)
export function linhasDe(raw: Raw[]): Linha[] {
  return raw.filter((r) => Math.abs(r.amount) >= 0.005).map((r, n) => {
    const p = parcela(r.desc);
    return { d: r.d, desc: p.desc, v: cents(Math.abs(r.amount)), tipo: tipoLinha(r.desc, r.amount > 0), n, ...(p.parc && r.amount < 0 ? { parc: p.parc } : {}) };
  });
}
// Quase tudo positivo e os "pagamentos" negativos: o arquivo veio com o sinal trocado
export function sinalTrocado(raw: Raw[]) {
  const pag = raw.filter((r) => RE_PAG.test(plain(r.desc)));
  if (pag.length) return pag.filter((r) => r.amount < 0).length > pag.length / 2 && raw.filter((r) => r.amount > 0).length >= raw.length / 2;
  return raw.filter((r) => r.amount > 0).length > raw.length * 0.7;
}

// ---------- prova ----------
export const somaLinhas = (l: Linha[]) => cents(l.reduce((t, x) => t + (x.tipo === "pagamento" ? 0 : x.tipo === "credito" ? -x.v : x.v), 0));
export function prova(l: Linha[], total: number | null) {
  const soma = somaLinhas(l);
  return { soma, dif: total === null ? null : cents(total - soma), ok: total !== null && Math.abs(total - soma) < 0.005 };
}

// ---------- a fatura certa ----------
// Mes da fatura: o do vencimento; sem ele, o mes em que cai a maioria das compras a vista
export function mesFatura(card: Card, f: Pick<Fatura, "linhas" | "venc">) {
  if (f.venc) return monthOf(f.venc);
  const c: Record<string, number> = {};
  for (const l of f.linhas) if (l.tipo !== "pagamento" && !l.parc) { const m = faturaMonth(card, l.d); c[m] = (c[m] ?? 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}
// Data em que a linha e gravada. Parcela: o banco costuma mostrar a data da compra original; aqui ela fica no mes dela (compra + k-1),
// como no lancamento a mao. Se mesmo assim a conta por data der outra fatura, "fat" guarda a certa
export function onde(card: Card, fm: string, l: Linha): { d: string; fat?: string } {
  const cands = l.parc && l.parc[0] > 1 ? [dayIn(addMonths(monthOf(l.d), l.parc[0] - 1), Number(l.d.slice(8, 10))), l.d] : [l.d];
  const d = cands.find((x) => faturaMonth(card, x) === fm);
  return d ? { d } : { d: cands[0], fat: fm };
}
// Muitas compras fora da fatura pela data: o dia de fechamento cadastrado pode estar errado
export function fechamentoErrado(card: Card, fm: string, l: Linha[]) {
  const av = l.filter((x) => x.tipo === "compra" && !x.parc);
  if (av.length < 4) return null;
  const fora = av.filter((x) => faturaMonth(card, x.d) !== fm).length;
  if (fora < Math.max(2, av.length * 0.2)) return null;
  for (let delta = 1; delta <= 15; delta++)
    for (const day of [card.closeDay - delta, card.closeDay + delta]) {
      if (day < 1 || day > 31) continue;
      if (!av.some((x) => faturaMonth({ ...card, closeDay: day }, x.d) !== fm)) return day;
    }
  return null;
}

// ---------- o que coincide ----------
const palavras = (s: string) => plain(s).replace(/[^a-z0-9 ]+/g, " ").split(" ").filter((w) => w.length >= 4 && !/^\d+$/.test(w));
const parecido = (a: string, b: string) => { const x = palavras(a), y = palavras(b); return x.some((w) => y.some((z) => w.startsWith(z.slice(0, 6)) || z.startsWith(w.slice(0, 6)))) || (!!descKey(a) && descKey(a) === descKey(b)); };
const igual = (a: number, b: number, tol = 0.011) => Math.abs(a - b) <= tol;
export const extLinha = (card: string, fm: string, l: Linha, k: number) => `fat|${card}|${fm}|${l.d}|${plain(l.desc).replace(/[^a-z0-9]+/g, "")}|${(l.tipo === "credito" ? -1 : 1) * Math.round(l.v * 100)}|${l.parc?.join("-") ?? ""}|${k}`;

export type Pergunta =
  | { id: string; kind: "mesma"; linha: Linha; m: string; g: Gasto; difValor: boolean } // ja lancada
  | { id: string; kind: "parcela"; linha: Linha; base: Gasto; difValor: boolean } // prevista por uma parcela anterior
  | { id: string; kind: "assinatura"; linha: Linha; sub: CardSub; v: number; difValor: boolean }
  | { id: string; kind: "ausente"; m: string; g: Gasto } // lancada na fatura e nao veio no arquivo
  | { id: string; kind: "subAusente"; sub: CardSub; v: number };
export type Nova = { linha: Linha; ext: string; cat: string; auto?: Gasto }; // auto = continuacao de uma parcela que o proprio banco ja trouxe
export type Analise = { novas: Nova[]; perguntas: Pergunta[]; ja: Linha[]; pagamentos: Linha[]; exts: Map<Linha, string>; parcial: boolean }; // parcial = boa parte do que estava lancado nao veio (fatura parcial ou de outro cartao)

export function analisar(card: Card, fm: string, linhas: Linha[], months: Record<string, MonthDoc>, setup: GastosSetup): Analise {
  const seen: Record<string, number> = {};
  const exts = new Map<Linha, string>();
  for (const l of linhas) { const b = extLinha(card.id, fm, l, 0); seen[b] = (seen[b] ?? -1) + 1; exts.set(l, extLinha(card.id, fm, l, seen[b])); }
  const items = Object.entries(months).flatMap(([m, md]) => md.items.filter((g) => g.card === card.id).map((g) => ({ m, g })));
  const extsJa = new Set(items.map((x) => x.g.ext).filter(Boolean));
  const usados = new Set<string>(), subsUsadas = new Set<string>();
  const novas: Nova[] = [], perguntas: Pergunta[] = [], ja: Linha[] = [], pagamentos: Linha[] = [];
  for (const x of items) if (x.g.ext && [...exts.values()].includes(x.g.ext)) usados.add(x.g.id);

  const fila: Linha[] = [];
  for (const l of linhas) {
    if (l.tipo === "pagamento") pagamentos.push(l);
    else if (extsJa.has(exts.get(l))) ja.push(l);
    else fila.push(l);
  }
  // melhores encontros primeiro, cada lancamento responde por uma linha so
  type Cand = { l: Linha; score: number; x: { m: string; g: Gasto } };
  const cands: Cand[] = [];
  for (const l of fila)
    for (const x of items) {
      const { g } = x;
      const cred = g.tipo === "receita" || isCardCredit(g);
      if (usados.has(g.id) || cred !== (l.tipo === "credito")) continue;
      const w = onde(card, fm, l), df = Math.min(dias(g.d, w.d), dias(g.d, l.d)), nome = parecido(g.desc, l.desc), mesmoV = igual(g.v, l.v);
      const parcOk = !!l.parc && !!g.parc && l.parc[0] === g.parc[0] && l.parc[1] === g.parc[1];
      if (l.parc && g.parc && !parcOk) continue;
      const naFat = fatOf(card, g) === fm;
      if (!naFat && !(mesmoV && df <= 3)) continue;
      if (!mesmoV && !(Math.abs(g.v - l.v) <= Math.max(1, l.v * 0.1) && (parcOk || nome) && (parcOk || df <= 4))) continue;
      if (mesmoV && !(df <= 4 || nome || parcOk)) continue;
      cands.push({ l, x, score: (mesmoV ? 4 : 0) + (parcOk ? 3 : 0) + (nome ? 2 : 0) + (naFat ? 1 : 0) - df / 10 });
    }
  cands.sort((a, b) => b.score - a.score);
  const feitas = new Set<Linha>();
  for (const c of cands) {
    if (feitas.has(c.l) || usados.has(c.x.g.id)) continue;
    feitas.add(c.l); usados.add(c.x.g.id);
    perguntas.push({ id: `mesma:${c.x.g.id}`, kind: "mesma", linha: c.l, m: c.x.m, g: c.x.g, difValor: !igual(c.x.g.v, c.l.v, 0.005) });
  }
  // assinaturas desta fatura
  const cobr = subCharges(card, fm).filter((g) => faturaMonth(card, g.d) === fm);
  for (const l of fila) {
    if (feitas.has(l) || l.parc || l.tipo === "credito") continue;
    const hit = cobr.filter((g) => !subsUsadas.has(g.sub!)).map((g) => ({ g, nome: parecido(g.desc, l.desc), mesmo: igual(g.v, l.v), df: dias(g.d, l.d) }))
      .filter((x) => (x.nome && Math.abs(x.g.v - l.v) <= x.g.v * 0.5) || (x.mesmo && x.df <= 3)).sort((a, b) => Number(b.nome) - Number(a.nome) || Number(b.mesmo) - Number(a.mesmo) || a.df - b.df)[0];
    if (!hit) continue;
    feitas.add(l); subsUsadas.add(hit.g.sub!);
    const sub = card.subs!.find((s) => s.id === hit.g.sub)!;
    perguntas.push({ id: `sub:${sub.id}`, kind: "assinatura", linha: l, sub, v: hit.g.v, difValor: !igual(hit.g.v, l.v, 0.005) });
  }
  // parcelas previstas por uma anterior
  const bases = new Map<string, Gasto>();
  for (const { g } of items) if (g.parc && !isCardCredit(g)) { const k = `${descKey(g.desc)}|${g.parc[1]}|${Math.round(g.v)}`; const b = bases.get(k); if (!b || b.parc![0] < g.parc[0]) bases.set(k, g); }
  const basesUsadas = new Set<string>();
  for (const l of fila) {
    if (feitas.has(l)) continue;
    const base = !l.parc ? undefined : [...bases.values()].filter((g) => !basesUsadas.has(g.id) && g.parc![1] === l.parc![1] && g.parc![0] < l.parc![0] && igual(g.v, l.v, Math.max(0.05, l.v * 0.01)))
      .sort((a, b) => Number(parecido(b.desc, l.desc)) - Number(parecido(a.desc, l.desc)) || b.parc![0] - a.parc![0])[0];
    if (base && (parecido(base.desc, l.desc) || dias(onde(card, fm, l).d, dayIn(addMonths(monthOf(base.d), l.parc![0] - base.parc![0]), Number(base.d.slice(8, 10)))) <= 4)) {
      feitas.add(l); basesUsadas.add(base.id);
      // o proprio banco trouxe a parcela anterior com este nome: continua sozinha
      if (base.ext?.startsWith("fat|") && plain(base.desc) === plain(l.desc)) novas.push({ linha: l, ext: exts.get(l)!, cat: base.cat, auto: base });
      else perguntas.push({ id: `parc:${base.id}:${l.n}`, kind: "parcela", linha: l, base, difValor: !igual(base.v, l.v, 0.005) });
      continue;
    }
    const c = l.tipo === "encargo" ? "Impostos e tarifas" : categorize(l.desc, false, setup.rules, setup.ownName).cat;
    novas.push({ linha: l, ext: exts.get(l)!, cat: c });
  }
  // o que estava na fatura e nao veio
  for (const { m, g } of items)
    if (!usados.has(g.id) && !isCardCredit(g) && fatOf(card, g) === fm && !ja.some((l) => exts.get(l) === g.ext)) perguntas.push({ id: `aus:${g.id}`, kind: "ausente", m, g });
  for (const g of cobr) if (!subsUsadas.has(g.sub!) && !ja.some((l) => parecido(l.desc, g.desc) && igual(l.v, g.v))) perguntas.push({ id: `subaus:${g.sub}`, kind: "subAusente", sub: card.subs!.find((s) => s.id === g.sub)!, v: g.v });
  // metade ou mais do que estava na fatura nao veio: o arquivo deve ser parcial ou de outro cartao
  const faltou = perguntas.filter((p) => p.kind === "ausente" || p.kind === "subAusente").length;
  const achou = perguntas.filter((p) => p.kind === "assinatura" || (p.kind === "mesma" && fatOf(card, p.g) === fm)).length + ja.length;
  return { novas, perguntas, ja, pagamentos, exts, parcial: faltou >= 2 && faltou >= achou };
}

// ---------- respostas ----------
// mesma: "banco"/"meu" = e a mesma (com o valor de quem); parcela: "sim"; assinatura: "sim" (so este mes) / "novo" (daqui em diante);
// ausente: manter / proxima / apagar; subAusente: manter / pular / cancelar; "outra" = nao e a mesma
export type Resposta = "banco" | "meu" | "sim" | "novo" | "outra" | "manter" | "proxima" | "apagar" | "pular" | "cancelar";
// parcial: nada que estava lancado e mexido sem a pessoa escolher
export function sugestao(p: Pergunta, parcial = false): Resposta {
  switch (p.kind) {
    case "mesma": return "banco";
    case "parcela": return "sim";
    case "assinatura": return p.difValor ? "novo" : "sim";
    case "ausente": return parcial ? "manter" : "proxima";
    case "subAusente": return parcial ? "manter" : "pular";
  }
}

export type ImportFatura = FatImport; // para desfazer
export type Gravar = { months: Record<string, MonthDoc>; mudou: string[]; subs?: CardSub[]; desfazer: ImportFatura; novas: number; ligadas: number };

// Monta tudo o que vai ser gravado, sem gravar. extra = linha digitada ou ajuste da fatura
export function aplicar(card: Card, fm: string, a: Analise, resp: Record<string, Resposta>, months: Record<string, MonthDoc>, opt: {
  novas: { nova: Nova; on: boolean; cat: string; desc?: string }[]; pagamentos?: Linha[]; ajuste?: number; newId: () => string; now?: number; setup: GastosSetup;
}): Gravar {
  const out: Record<string, MonthDoc> = { ...months };
  const mudou = new Set<string>();
  const add: string[] = [], prev: { m: string; g: Gasto }[] = [];
  let subs = card.subs ? card.subs.map((s) => ({ ...s })) : undefined, mexeuSubs = false, ligadas = 0;
  const por = (g: Gasto) => { const m = monthOf(g.d); out[m] = { items: [...(out[m]?.items ?? []), g] }; mudou.add(m); add.push(g.id); };
  const trocar = (m: string, g: Gasto, novo: Gasto | null) => {
    prev.push({ m, g }); mudou.add(m);
    out[m] = { items: out[m].items.flatMap((x) => (x.id === g.id ? (novo ? [novo] : []) : [x])) };
  };
  const criar = (l: Linha, cat: string, desc: string): Gasto => ({
    id: opt.newId(), ...onde(card, fm, l), desc, v: l.v, tipo: l.tipo === "credito" ? "receita" : "gasto", io: l.tipo === "credito" ? "in" : "out", cat, src: "import",
    ext: a.exts.get(l) ?? extLinha(card.id, fm, l, 0), card: card.id, ...(l.parc ? { parc: l.parc } : {}),
  });
  const catDe = (l: Linha) => (l.tipo === "encargo" ? "Impostos e tarifas" : categorize(l.desc, false, opt.setup.rules, opt.setup.ownName).cat);
  for (const p of a.perguntas) {
    const r = resp[p.id] ?? sugestao(p, a.parcial);
    if (r === "outra" && "linha" in p) { por(criar(p.linha, catDe(p.linha), p.linha.desc)); continue; }
    if (p.kind === "mesma") {
      const l = p.linha, naFat = fatOf(card, p.g) === fm;
      trocar(p.m, p.g, { ...p.g, v: r === "meu" ? p.g.v : l.v, ext: a.exts.get(l), ...(naFat ? {} : { fat: fm }) });
      ligadas++;
    } else if (p.kind === "parcela") {
      // o nome e a categoria da pessoa continuam (e a previsao das proximas reconhece a compra)
      por({ ...criar(p.linha, p.base.cat, p.base.desc), tipo: p.base.tipo, ...(p.base.io ? { io: p.base.io } : {}), ...(p.base.ref ? { ref: p.base.ref } : {}) });
      ligadas++;
    } else if (p.kind === "assinatura") {
      ligadas++;
      if (p.difValor) {
        mexeuSubs = true;
        const m = subCharges(card, fm).find((g) => g.sub === p.sub.id && faturaMonth(card, g.d) === fm);
        const mes = m ? monthOf(m.d) : fm;
        subs = subs!.map((s) => {
          if (s.id !== p.sub.id) return s;
          const st = (s.steps ?? []).filter((x) => x.from !== mes && !(r === "sim" && x.from === addMonths(mes, 1)));
          const volta = (s.steps ?? []).find((x) => x.from === addMonths(mes, 1));
          return { ...s, steps: [...st, { from: mes, v: p.linha.v }, ...(r === "novo" ? [] : [volta ?? { from: addMonths(mes, 1), v: subValue(s, mes) }])].sort((x, y) => x.from.localeCompare(y.from)) };
        });
      }
    } else if (p.kind === "ausente") {
      if (r === "apagar") trocar(p.m, p.g, null);
      else if (r === "proxima") trocar(p.m, p.g, { ...p.g, fat: addMonths(fm, 1) });
    } else {
      const c = subCharges(card, fm).find((g) => g.sub === p.sub.id && faturaMonth(card, g.d) === fm);
      const mes = c ? monthOf(c.d) : fm;
      if (r === "pular" || r === "cancelar") {
        mexeuSubs = true;
        subs = subs!.map((s) => (s.id !== p.sub.id ? s : r === "pular" ? { ...s, skip: [...new Set([...(s.skip ?? []), mes])] } : { ...s, end: addMonths(mes, -1) }));
      }
    }
  }
  let novas = 0;
  for (const x of opt.novas) {
    if (!x.on) continue;
    const b = x.nova.auto;
    por(b ? { ...criar(x.nova.linha, x.cat, b.desc), tipo: b.tipo } : criar(x.nova.linha, x.cat, x.desc?.trim() || x.nova.linha.desc));
    novas++;
  }
  for (const l of opt.pagamentos ?? []) por({ ...criar(l, "Fatura do cartao", l.desc), tipo: "neutro", io: "in" });
  if (opt.ajuste && Math.abs(opt.ajuste) >= 0.005) {
    const l: Linha = { d: `${fm}-01`, desc: "Ajuste da fatura", v: cents(Math.abs(opt.ajuste)), tipo: opt.ajuste < 0 ? "credito" : "compra", n: -1 };
    por({ ...criar(l, "Impostos e tarifas", l.desc), fat: fm });
    novas++;
  }
  return { months: out, mudou: [...mudou].sort(), ...(mexeuSubs ? { subs } : {}), novas, ligadas,
    desfazer: { at: opt.now ?? Date.now(), fm, add, prev, ...(mexeuSubs ? { subs: card.subs ?? [] } : {}) } };
}
// Desfaz a importacao: tira o que entrou e devolve o que foi trocado ou apagado
export function desfazer(d: ImportFatura, months: Record<string, MonthDoc>) {
  const out: Record<string, MonthDoc> = {};
  const add = new Set(d.add), prev = new Map(d.prev.map((x) => [x.g.id, x]));
  const meses = new Set<string>(d.prev.map((x) => x.m));
  for (const [m, md] of Object.entries(months)) if (md.items.some((g) => add.has(g.id) || prev.has(g.id))) meses.add(m);
  for (const m of meses) {
    const items = (months[m]?.items ?? []).filter((g) => !add.has(g.id) && !prev.has(g.id));
    out[m] = { items: [...items, ...d.prev.filter((x) => x.m === m).map((x) => x.g)] };
  }
  return out;
}
// Faturas que fecharam ha pouco e ainda nao foram importadas (do fechamento ate 5 dias depois do vencimento), em cartoes em uso
export function fechadasSemImportar(setup: GastosSetup, months: Record<string, MonthDoc>, today = todayBR(), visto: string[] = setup.plan?.comum ?? []) {
  return setup.cards.flatMap((c) => {
    const open = faturaMonth(c, today), fm = addMonths(open, -1);
    const due = dayIn(fm, c.dueDay), close = closeDateOf(c, fm);
    if (close > today || dias(due, today) > 5 && due < today) return [];
    const f = cardStatus(c, months, today).all.find((x) => x.m === fm);
    if (!f || (setup.fatImports?.[c.id]?.fm ?? "") >= fm || visto.includes(`fat:${c.id}:${fm}`)) return [];
    return [{ card: c, fm, v: f.v, due }];
  });
}
// Total que o site passa a mostrar para a fatura (tem de ser o do banco)
export const totalNoSite = (card: Card, fm: string, months: Record<string, MonthDoc>) => cents(cardStatus(card, months).all.find((f) => f.m === fm)?.v ?? 0);
