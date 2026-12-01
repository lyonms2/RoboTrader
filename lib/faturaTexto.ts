import { addMonths, guessBank, monthOf, plain, todayBR } from "./gastos";
import { parcela, prova, tipoLinha, ehPagamento, type Fatura, type Linha } from "./fatura";

// Leitor generico da fatura em texto (PDF ou colada). Nao conhece o desenho de nenhum banco: acha linhas "data, descricao, valor",
// o total e o vencimento. Quem diz se leu certo e a prova da soma. Calculo puro

export type Palavra = { p: number; x: number; y: number; w: number; h: number; s: string }; // p = pagina; y cresce para baixo

const MES: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const MES_RE = "jan(?:eiro)?|fev(?:ereiro)?|mar(?:co|ço)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?";
const DATA = `(\\d{1,2})\\s*(?:[\\/.]\\s*(\\d{1,2})(?:\\s*[\\/.]\\s*(\\d{4}|\\d{2}))?(?![\\d,])|\\s(?:de\\s+)?(${MES_RE})\\b\\.?(?:\\s*(?:de\\s+)?(\\d{4})\\b)?)`;
const RE_DATA_INI = new RegExp(`^${DATA}(?=\\s|$|[-–|])`, "i");
const RE_DATA = new RegExp(DATA, "i");
const NUM = "\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2}";
const RE_VAL_FIM = new RegExp(`(?:^|\\s)([-−–+]?)\\s*(?:(R\\$|US\\$|\\$)\\s*)?([-−–+]?)\\s*(${NUM})\\s*([-−–+]|[CD](?:R|B)?)?\\s*$`, "i");
const RE_VAL = new RegExp(`([-−–]?)\\s*(?:R\\$\\s*)?([-−–]?)\\s*(${NUM})`, "gi");
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

// ---------- PDF: palavras com posicao -> linhas de texto ----------
// Junta o que esta na mesma altura. Se a pagina tem duas colunas de lancamentos, le a da esquerda e depois a da direita
export function linhasDoPdf(palavras: Palavra[]): string[] {
  const out: string[] = [];
  const pags = [...new Set(palavras.map((w) => w.p))].sort((a, b) => a - b);
  for (const p of pags) {
    const ws = palavras.filter((w) => w.p === p && w.s.trim());
    const corte = colunas(ws);
    const partes = corte === null ? [ws] : [ws.filter((w) => w.x < corte), ws.filter((w) => w.x >= corte)];
    for (const parte of partes) out.push(...fileiras(parte));
  }
  return out;
}
function fileiras(ws: Palavra[]): string[] {
  const s = [...ws].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { y: number; h: number; ws: Palavra[] }[] = [];
  for (const w of s) {
    const r = rows.length ? rows[rows.length - 1] : null;
    if (r && Math.abs(w.y - r.y) <= Math.max(2, Math.min(r.h, w.h) * 0.45)) r.ws.push(w);
    else rows.push({ y: w.y, h: w.h, ws: [w] });
  }
  return rows.map((r) => {
    const l = r.ws.sort((a, b) => a.x - b.x);
    let t = "", fim = -1;
    for (const w of l) { t += (t && w.x - fim > Math.max(0.6, w.h * 0.12) ? " " : "") + w.s; fim = w.x + w.w; }
    return t.replace(/\s+/g, " ").trim();
  }).filter(Boolean);
}
// x que separa duas colunas de lancamentos: datas comecando em dois lugares bem distantes, varias vezes cada
function colunas(ws: Palavra[]): number | null {
  if (!ws.length) return null;
  const larg = Math.max(...ws.map((w) => w.x + w.w)) - Math.min(...ws.map((w) => w.x));
  const xs = ws.filter((w) => /^\d{1,2}[\/.]\d{1,2}([\/.]\d{2,4})?$/.test(w.s.trim())
    // comeco de lancamento: nada colado a esquerda na mesma altura (senao e data no meio do texto ou parcela)
    && !ws.some((o) => o !== w && Math.abs(o.y - w.y) < 2 && o.x < w.x && w.x - (o.x + o.w) < 14)).map((w) => w.x).sort((a, b) => a - b);
  const grupos: number[][] = [];
  for (const x of xs) { const g = grupos[grupos.length - 1]; if (g && x - g[g.length - 1] < 10) g.push(x); else grupos.push([x]); }
  const fortes = grupos.filter((g) => g.length >= 3);
  if (fortes.length < 2) return null;
  const a = fortes[0][0], b = fortes[fortes.length - 1][0];
  return b - a > larg * 0.35 ? b - 4 : null;
}

// ---------- texto -> fatura ----------
const IGNORA = /proximas? faturas?|lancamentos futuros|compras futuras|parcelas? futuras?|a vencer|demais faturas|parcelamento (da|de|do)|parcele|opcoes? (de|para) (pagamento|parcelamento)|financiamento|simula|limites?\b|taxas?\b|encargos (financeiros|por atraso|contratuais)|resumo d|pontos|recompensa|cashback acumulado|informacoes|atencao|central de|ouvidoria|\bsac\b|codigo de barras|linha digitavel|autenticacao|beneficiario/;
const ATIVA = /lancamentos|compras|transac|despesas|movimenta|detalh|historico|extrato|pagamentos?\b|cartao (final|virtual|fisico|adicional)|final \d{4}|produtos e servicos|servicos|nacionais|internacionais|creditos/;
const FORA = /^(sub)?total\b|^saldo\b|^limite|^valor (total|da|desta|do|minimo|a pagar)|^vencimento|^pagamento minimo|^melhor dia|^fechamento|^periodo|^emissao|^emitid|^previsao|^cotacao|^dolar\b|^fatura (atual|anterior|de)|^proxim/;
const TOTAIS = [/total (desta|da sua|da|dessa|de sua) fatura/, /valor (total )?(desta|da|de sua|da sua) fatura/, /total a pagar/, /valor a pagar/, /fatura atual/, /pagamento total/, /valor do documento/, /esta fatura/, /sua fatura.*(no valor|e de)/];

type D = { dia: number; mes: number; ano?: number };
function dataDe(m: RegExpMatchArray): D | null {
  const dia = Number(m[1]), mes = m[2] ? Number(m[2]) : MES[plain(m[4]).slice(0, 3)];
  const a = m[3] ?? m[5];
  if (!(dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12)) return null;
  return { dia, mes, ...(a ? { ano: Number(a.length === 2 ? `20${a}` : a) } : {}) };
}
const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
// Ano da linha: o que deixa a data mais perto do esperado (um mes antes do vencimento, menos as parcelas ja pagas)
function anoDe(d: D, venc: string, k: number): string {
  if (d.ano) return iso(d.ano, d.mes, d.dia);
  const alvo = Date.parse(`${addMonths(monthOf(venc), -(k - 1))}-${venc.slice(8)}T12:00:00Z`) - 25 * 86_400_000 || Date.parse(`${addMonths(monthOf(venc), -k)}-15T12:00:00Z`);
  const y = Number(venc.slice(0, 4));
  return [y + 1, y, y - 1, y - 2, y - 3, y - 4, y - 5].map((a) => iso(a, d.mes, d.dia)).filter((x) => x <= venc)
    .sort((a, b) => Math.abs(Date.parse(a) - alvo) - Math.abs(Date.parse(b) - alvo))[0] ?? iso(y, d.mes, d.dia);
}

export function lerTexto(linhas: string[], nome = ""): Fatura {
  const L = linhas.map((l) => l.replace(/ /g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const P = L.map(plain);
  const texto = L.join("\n");

  // vencimento: perto da palavra, na mesma linha ou nas duas seguintes
  let venc: string | null = null;
  const hoje = todayBR();
  for (let i = 0; i < P.length && !venc; i++) {
    const j = P[i].search(/venc(imento|e|er)?\b/);
    if (j < 0 || /dia de vencimento|limite/.test(P[i])) continue;
    for (const t of [L[i].slice(Math.max(0, j)), L[i + 1] ?? "", L[i + 2] ?? ""]) {
      const m = t.match(RE_DATA), d = m && dataDe(m);
      if (!d) continue;
      // sem ano: o mais perto de hoje
      venc = d.ano ? iso(d.ano, d.mes, d.dia) : [-1, 0, 1].map((k) => iso(Number(hoje.slice(0, 4)) + k, d.mes, d.dia)).sort((a, b) => Math.abs(Date.parse(a) - Date.parse(hoje)) - Math.abs(Date.parse(b) - Date.parse(hoje)))[0];
      break;
    }
  }
  const ref = venc ?? hoje;

  // lancamentos
  const out: Linha[] = [], duvidas: string[] = [];
  let ativo = true, dataGrupo: D | null = null, pend: { d: D; t: string; n: number } | null = null, secPag = false;
  const guarda = (d: D, resto: string): boolean => {
    let r = resto.replace(/^[-–|·:]\s*/, "").replace(/^\d{2}:\d{2}(:\d{2})?\s+/, "");
    const m = r.match(RE_VAL_FIM);
    if (!m) return false;
    r = r.slice(0, m.index).trim();
    // valor em outra moeda antes do real: fica so o ultimo
    for (let k = 0; k < 2; k++) { const o = r.match(RE_VAL_FIM); if (o && r.slice(0, o.index).trim()) r = r.slice(0, o.index).trim(); }
    r = r.replace(/\b(US\$|USD|BRL|R\$)\s*$/i, "").replace(/\d{11,}/g, "").replace(/(\*{2,}|x{4,})\s*\d{4}\b/gi, "").replace(/\s+/g, " ").replace(/[\s\-–|·]+$/, "").trim();
    const v = num(m[4]);
    if (!/[a-z]/i.test(r) || FORA.test(plain(r)) || !(v > 0)) return true; // linha de resumo: consumida, sem lancar
    const neg = /[-−–+]/.test(m[1] + m[3]) || /^[-−–]$|^C/i.test(m[5] ?? "");
    const p = parcela(r);
    const tipo = ehPagamento(r) && (neg || secPag) ? "pagamento" as const : tipoLinha(r, neg);
    out.push({ d: anoDe(d, ref, p.parc?.[0] ?? 1), desc: p.desc, v: Math.round(v * 100) / 100, tipo, n: out.length, ...(p.parc && tipo !== "credito" && tipo !== "pagamento" ? { parc: p.parc } : {}) });
    return true;
  };
  const duvida = (t: string) => { if (duvidas.length < 10 && !duvidas.includes(t)) duvidas.push(t); };
  for (let i = 0; i < L.length; i++) {
    const l = L[i], pl = P[i];
    const md = l.match(RE_DATA_INI), d = md && dataDe(md);
    const rest = md ? l.slice(md[0].length).trim() : "";
    if (!d) {
      if (pend) {
        // continuacao da descricao ou o valor na linha de baixo
        const junto = `${pend.t} ${l}`;
        if (RE_VAL_FIM.test(l) && !FORA.test(pl)) { if (ativo && guarda(pend.d, junto)) { pend = null; continue; } }
        else if (++pend.n <= 2 && !IGNORA.test(pl) && !ATIVA.test(pl)) { pend.t = junto; continue; }
        pend = null;
      }
      const temV = RE_VAL_FIM.test(l);
      // titulo de secao: linha curta, sem valor (ou um total)
      if (!temV || FORA.test(pl)) {
        if (IGNORA.test(pl) && l.length < 90) { ativo = false; dataGrupo = null; secPag = false; }
        else if (ATIVA.test(pl) && l.length < 90) { ativo = true; dataGrupo = null; secPag = /^pagamentos?\b/.test(pl) && !/compras|lancamentos/.test(pl); }
        continue;
      }
      // bancos que agrupam por dia: a data vem sozinha em cima
      if (dataGrupo && ativo && !IGNORA.test(pl)) guarda(dataGrupo, l);
      continue;
    }
    if (pend) { if (ativo && /\d[,.]\s?\S?\d/.test(pend.t)) duvida(pend.t); pend = null; }
    if (!rest) { if (ativo) dataGrupo = d; continue; }
    if (!ativo) continue;
    // segunda data logo depois (data do lancamento e da compra)
    const m2 = rest.match(RE_DATA_INI);
    const r2 = m2 && dataDe(m2) && rest.slice(m2[0].length).trim() ? rest.slice(m2[0].length).trim() : rest;
    if (guarda(d, r2)) { dataGrupo = null; continue; }
    if (/\d[,.]\s?[\dOolI]{1,2}\b/.test(r2) && /[a-z]{3}/i.test(r2)) { duvida(l); continue; }
    if (/[a-z]{2}/i.test(r2)) pend = { d, t: r2, n: 0 };
  }

  // total: candidatos perto dos rotulos; se algum e igual a soma, e ele
  const cands: number[] = [];
  for (const re of TOTAIS)
    for (let i = 0; i < P.length; i++) {
      const j = P[i].search(re);
      if (j < 0 || IGNORA.test(P[i]) && /parcel|proxim|limite/.test(P[i])) continue;
      for (const t of [L[i].slice(j), L[i + 1] ?? "", L[i + 2] ?? ""]) {
        const vs = [...t.matchAll(RE_VAL)].map((m) => (m[1] || m[2] ? -1 : 1) * num(m[3]));
        if (vs.length) { cands.push(...vs); break; }
      }
    }
  const soma = prova(out, null).soma;
  const total = cands.find((v) => Math.abs(v - soma) < 0.005) ?? cands.find((v) => v > 0) ?? null;
  return { linhas: out, total, venc, banco: guessBank(texto.slice(0, 4000), nome), duvidas };
}

// Forma das linhas para relatar um erro de leitura: letras e numeros trocados, so ficam as palavras de estrutura
const FICA = new Set("total desta da de do a pagar fatura valor vencimento vence em lancamentos lançamentos compras pagamento pagamentos recebido parcela parc r$ us$ data descricao descrição cartao cartão final proxima próxima proximas próximas faturas saldo anterior limite encargos juros iof estorno credito crédito debito débito nacionais internacionais resumo subtotal jan fev mar abr mai jun jul ago set out nov dez".split(" "));
export function relato(linhas: string[], f: Fatura): string {
  const forma = (l: string) => l.split(/(\s+)/).map((w) => (FICA.has(w.toLowerCase().replace(/[:.,]$/, "")) ? w : w.replace(/[A-ZÀ-Ý]/g, "A").replace(/[a-zà-ÿ]/g, "a").replace(/\d/g, "9"))).join("");
  return [`lidas: ${f.linhas.length}; total: ${f.total === null ? "nao achei" : "achei"}; vencimento: ${f.venc ? "achei" : "nao achei"}; banco: ${f.banco ?? "nao sei"}; duvidas: ${f.duvidas.length}`, ...linhas.slice(0, 250).map(forma)].join("\n");
}
