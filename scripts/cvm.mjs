// Gera public/dados/empresas.json com os dados abertos da CVM (demonstracoes anuais, DFP, e cadastro, FCA).
// Rodar a cada trimestre: node scripts/cvm.mjs [pasta-de-cache]. Sem dependencias (Node 24). Baixa ~130 MB na primeira vez.
// Fonte: dados.cvm.gov.br, licenca ODbL (a base derivada tambem fica aberta, com atribuicao). Valores em R$ milhoes.
//
// - Dividendos pagos e lucro: demonstracao INDIVIDUAL (o que a propria companhia pagou aos acionistas dela, sem minoritarios de
//   controladas). Sem linha na individual, usa a consolidada, sem as linhas de nao controladores, e marca "c"
// - Caixa das operacoes e divida liquida: CONSOLIDADO (ou individual, se a empresa nao consolida)
// - Banco e seguradora: sem divida liquida (o plano de contas e outro; divida e materia-prima)
// - Cada ano usa o que foi publicado no proprio ano (versao mais nova); se faltar, a coluna do ano anterior da publicacao seguinte
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { inflateRawSync } from "node:zlib";

const BASE = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC";
const cache = process.argv[2] ?? join(tmpdir(), "cvm");
mkdirSync(cache, { recursive: true });
const hoje = new Date();
const ANO1 = 2016, ANO2 = hoje.getUTCFullYear(); // a DFP do ano corrente so tem quem fecha o exercicio no meio do ano

async function baixa(tipo, ano) {
  const nome = `${tipo.toLowerCase()}_cia_aberta_${ano}.zip`, arq = join(cache, nome);
  if (!existsSync(arq)) {
    const r = await fetch(`${BASE}/${tipo}/DADOS/${nome}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${nome}: HTTP ${r.status}`);
    writeFileSync(arq, Buffer.from(await r.arrayBuffer()));
  }
  return abre(readFileSync(arq));
}
function abre(b) {
  let e = b.length - 22;
  while (b.readUInt32LE(e) !== 0x06054b50) e--;
  const files = new Map();
  let p = b.readUInt32LE(e + 16);
  for (let i = b.readUInt16LE(e + 10); i > 0; i--) {
    const nl = b.readUInt16LE(p + 28);
    files.set(b.toString("latin1", p + 46, p + 46 + nl), { m: b.readUInt16LE(p + 10), s: b.readUInt32LE(p + 20), at: b.readUInt32LE(p + 42) });
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return (nome) => {
    const f = files.get(nome);
    if (!f) return null;
    const ini = f.at + 30 + b.readUInt16LE(f.at + 26) + b.readUInt16LE(f.at + 28), dat = b.subarray(ini, ini + f.s);
    return f.m === 0 ? dat : inflateRawSync(dat);
  };
}
function* linhas(buf) {
  if (!buf) return;
  let at = 0, cab = null;
  while (at < buf.length) {
    let fim = buf.indexOf(10, at);
    if (fim < 0) fim = buf.length;
    const c = buf.toString("latin1", at, fim).replace(/\r$/, "").split(";");
    at = fim + 1;
    if (!cab) { cab = c; continue; }
    if (c.length < cab.length) continue;
    yield Object.fromEntries(cab.map((k, i) => [k, c[i]]));
  }
}
const plain = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

// ---- linhas que interessam
const ehDiv = (d) => /dividend|capital proprio|capitais proprios|\bjcp\b|\bjscp\b|\bjsocp\b|pagamentos? de proventos|proventos pagos|remuneracao paga a?o?s? ?acionistas/.test(d);
const naoEh = (d) => /receb|a receber|nao controlador|nao-controlador|minoritari|a pagar|obrigac|obrig\.|debent|arrend|emprest|aumento|aporte|adiantamento para futuro|participacoes em|reversao|prescrit/.test(d);
function divPago(cd, ds) {
  const d = plain(ds);
  if (!ehDiv(d) || naoEh(d) || (/propost/.test(d) && !/pag/.test(d))) return false;
  if (cd.startsWith("6.03.")) return true;
  return /^6\.0[12]\./.test(cd) && /pag(o|a|amento)|distribu/.test(d); // poucas classificam fora de financiamento
}
const ehLucro = (cd, d) => /^3\.\d\d$/.test(cd) && /^(lucro|prejuizo|resultado)/.test(d) && /(periodo|exercicio)/.test(d) && !/antes|por acao|continuad|descontinuad/.test(d);

// doc[cnpj][ano] = { v: versao, ...}
const dados = new Map();
const de = (cnpj, ano) => { let m = dados.get(cnpj); if (!m) dados.set(cnpj, (m = new Map())); let x = m.get(ano); if (!x) m.set(ano, (x = {})); return x; };
// guarda contas cruas: chave -> { ver, ordem, contas }
function junta(cnpj, ano, chave, r, conta) {
  const x = de(cnpj, ano);
  const ult = r.ORDEM_EXERC.startsWith("ÚLT") || r.ORDEM_EXERC === "ULTIMO";
  const ver = Number(r.VERSAO), prio = ult ? 1e6 + ver : ver; // ultimo do proprio ano vale mais que penultimo do ano seguinte
  const cur = x[chave];
  if (!cur || prio > cur.prio) x[chave] = { prio, contas: [conta] };
  else if (prio === cur.prio) cur.contas.push(conta);
}
async function dfp(ano) {
  const z = await baixa("DFP", ano);
  if (!z) return;
  for (const tipo of ["ind", "con"]) {
    const le = (nome, chave, quer) => {
      for (const r of linhas(z(`dfp_cia_aberta_${nome}_${tipo}_${ano}.csv`))) {
        if (r.MOEDA !== "REAL") continue;
        const ds = plain(r.DS_CONTA);
        const k = quer(r.CD_CONTA, ds, r.DS_CONTA);
        if (!k) continue;
        const v = Number(r.VL_CONTA) * (r.ESCALA_MOEDA === "MIL" ? 1e-3 : 1e-6);
        if (!Number.isFinite(v)) continue;
        // exercicio de 12 meses so (fluxos): mudanca de exercicio social gera periodos curtos
        if (r.DT_INI_EXERC) { const dias = (Date.parse(r.DT_FIM_EXERC) - Date.parse(r.DT_INI_EXERC)) / 864e5; if (dias < 350 || dias > 380) continue; }
        junta(r.CNPJ_CIA, Number(r.DT_FIM_EXERC.slice(0, 4)), `${chave}_${tipo}`, r, { k, cd: r.CD_CONTA, ds, v });
      }
    };
    for (const m of ["MI", "MD"]) le(`DFC_${m}`, "dfc", (cd, ds, orig) => (cd === "6.01" ? "op" : divPago(cd, orig) ? "div" : cd === "6.03" ? "fin" : null));
    le("DRE", "dre", (cd, ds) => (ehLucro(cd, ds) ? "lucro" : null));
    le("BPP", "bpp", (cd, ds) => (/^2\.0[12]$/.test(cd) ? (/^passivo (circulante|nao circulante)$/.test(ds) ? "geral" : null)
      : (cd === "2.01.04" || cd === "2.02.01") && /^emprestimos e financiamentos$/.test(ds) ? "div" : null));
    le("BPA", "bpa", (cd, ds) => ((cd === "1.01.01" && /caixa/.test(ds)) || (cd === "1.01.02" && /aplicacoes financeiras/.test(ds)) ? "cx" : null));
  }
  console.log("DFP", ano, "empresas:", dados.size);
}
// soma so as folhas: se 6.03.05 e 6.03.05.01 aparecem, vale a mais detalhada
function soma(contas) {
  const l = contas.filter((c) => !contas.some((o) => o !== c && o.cd.startsWith(`${c.cd}.`)));
  return l.reduce((s, c) => s + c.v, 0);
}
const r1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);

function ano(x) {
  const pega = (chave, k) => x[chave]?.contas.filter((c) => c.k === k) ?? [];
  const divs = (t) => { const c = pega(`dfc_${t}`, "div"); return c.length ? Math.max(0, -soma(c)) : null; };
  let div = divs("ind"), fonte = "i";
  const dc = divs("con");
  if (div === null && dc !== null) { div = dc; fonte = "c"; }
  const luc = (t) => { const c = pega(`dre_${t}`, "lucro"); return c.length ? c.sort((a, b) => a.cd.localeCompare(b.cd)).at(-1).v : null; };
  // mesmo tipo de demonstracao para dividendo e lucro
  const lucro = fonte === "c" ? luc("con") ?? luc("ind") : luc("ind") ?? luc("con");
  const op = pega("dfc_con", "op")[0]?.v ?? pega("dfc_ind", "op")[0]?.v ?? null;
  const t = x.bpp_con ? "con" : "ind";
  const ehGeral = pega(`bpp_${t}`, "geral").length === 2 && pega(`bpp_${t}`, "div").length > 0;
  const cx = pega(`bpa_${t}`, "cx");
  const dl = ehGeral && cx.length ? soma(pega(`bpp_${t}`, "div")) - soma(cx) : null;
  if (div === null && lucro === null && op === null) return null;
  return [r1(div), r1(lucro), r1(op), r1(dl), ...(fonte === "c" && div !== null ? ["c"] : [])];
}

const setor = (s) => { const t = s.replace(/^Emp\. Adm\. Part\. ?- ?/i, "").trim(); return SETOR[t] ?? t; };
// codigo digitado errado no proprio cadastro da CVM (conferido em 01/12/2026): CNPJ -> codigo certo
const CODIGO = { "03.853.896/0001-40": "MBRF3", "08.902.291/0001-15": "CMIN3", "30.306.294/0001-45": "BPAC11", "33.042.730/0001-04": "CSNA3" };
// o mesmo setor aparece com dois nomes
const SETOR = { "Const. Civil, Mat. Const. e Decoração": "Construção Civil", "Construção Civil, Mat. Constr. e Decoração": "Construção Civil", "Máquinas, Equipamentos, Veículos e Peças": "Máquinas e Veículos", "Máqs., Equip., Veíc. e Peças": "Máquinas e Veículos", "Saneamento, Serv. Água e Gás": "Saneamento, Água e Gás" };
async function cadastro() {
  const emp = new Map();
  // o FCA mais novo manda; anos anteriores so completam codigos que sumiram do cadastro
  for (const a of [ANO2, ANO2 - 1, ANO2 - 2]) {
    const z = await baixa("FCA", a);
    if (!z) continue;
    const ger = new Map();
    for (const r of linhas(z(`fca_cia_aberta_geral_${a}.csv`))) { const c = ger.get(r.CNPJ_Companhia); if (!c || Number(r.Versao) >= Number(c.Versao)) ger.set(r.CNPJ_Companhia, r); }
    const vmax = new Map();
    const vm = [...linhas(z(`fca_cia_aberta_valor_mobiliario_${a}.csv`))];
    for (const r of vm) vmax.set(r.CNPJ_Companhia, Math.max(vmax.get(r.CNPJ_Companhia) ?? 0, Number(r.Versao)));
    for (const r of vm) {
      const tk = r.Mercado === "Bolsa" && CODIGO[r.CNPJ_Companhia] ? CODIGO[r.CNPJ_Companhia] : (r.Codigo_Negociacao ?? "").trim().toUpperCase();
      if (!/^[A-Z][A-Z0-9]{3}([3-8]|11)$/.test(tk) || Number(r.Versao) !== vmax.get(r.CNPJ_Companhia)) continue;
      const g = ger.get(r.CNPJ_Companhia);
      let e = emp.get(r.CNPJ_Companhia);
      if (!e) emp.set(r.CNPJ_Companhia, (e = { n: r.Nome_Empresarial, s: setor(g?.Setor_Atividade ?? ""), tk: new Set() }));
      const dono = [...emp.values()].find((x) => x.tk.has(tk));
      if (!dono) e.tk.add(tk);
    }
  }
  return emp;
}

const emp = await cadastro();
for (let a = ANO1; a <= ANO2; a++) await dfp(a);
const out = [];
for (const [cnpj, e] of emp) {
  const m = dados.get(cnpj);
  if (!m || !e.tk.size) continue;
  const fin = /banco|segur|bolsas de/.test(plain(e.s)); // divida e caixa de clientes fazem parte do negocio: divida liquida nao se aplica
  const a = {};
  for (const y of [...m.keys()].sort()) { if (y < ANO1) continue; const v = ano(m.get(y)); if (v) { if (fin) v[3] = null; a[y] = v; } }
  if (Object.keys(a).length) out.push({ n: e.n, s: e.s, ...(fin ? { f: 1 } : {}), tk: [...e.tk].sort(), a });
}
out.sort((x, y) => x.tk[0].localeCompare(y.tk[0]));
const doc = {
  gerado: hoje.toISOString().slice(0, 10),
  fonte: "CVM, Portal Dados Abertos (DFP e FCA), dados.cvm.gov.br",
  licenca: "Open Database License (ODbL) 1.0",
  campos: ["dividendos e JCP pagos", "lucro liquido", "caixa das operacoes", "divida liquida", "c = dividendo e lucro do consolidado"],
  unidade: "R$ milhoes",
  empresas: out,
};
mkdirSync("public/dados", { recursive: true });
writeFileSync("public/dados/empresas.json", JSON.stringify(doc).replace(/\{"n":/g, '\n{"n":') + "\n");
console.log("empresas:", out.length, "papeis:", out.reduce((s, x) => s + x.tk.length, 0));
