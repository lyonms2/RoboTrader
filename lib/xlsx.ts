// Leitor minimo de planilha .xlsx (so valores, sem formulas nem formatos), sem dependencia. Roda no navegador e no Node
export type Celula = string | number;
export type Aba = { nome: string; linhas: Celula[][] };
const MAX_ARQ = 8_000_000; // arquivo
const MAX_XML = 40_000_000; // soma do conteudo aberto

export async function lerXlsx(buf: ArrayBuffer): Promise<Aba[]> {
  if (buf.byteLength > MAX_ARQ) throw new Error("arquivo grande demais (limite de 8 MB)");
  const b = new Uint8Array(buf);
  const dv = new DataView(buf);
  if (b.length < 22 || b[0] !== 0x50 || b[1] !== 0x4b) throw new Error("não é uma planilha .xlsx");
  // fim do zip: procura a assinatura de tras para a frente
  let e = b.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("planilha incompleta");
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const files = new Map<string, { at: number; size: number; full: number; method: number }>();
  const nomeDe = (at: number, len: number) => new TextDecoder().decode(b.subarray(at, at + len));
  for (let i = 0; i < n && p + 46 <= b.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("planilha incompleta");
    const nl = dv.getUint16(p + 28, true);
    files.set(nomeDe(p + 46, nl), { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), full: dv.getUint32(p + 24, true), at: dv.getUint32(p + 42, true) });
    p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  let aberto = 0;
  const abrir = async (nome: string) => {
    const f = files.get(nome);
    if (!f) return null;
    aberto += f.full;
    if (aberto > MAX_XML) throw new Error("planilha grande demais");
    const ini = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true);
    const dados = b.slice(ini, ini + f.size);
    if (f.method === 0) return new TextDecoder().decode(dados);
    if (f.method !== 8) throw new Error("compressão não reconhecida");
    const r = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      total += value.length;
      if (total > MAX_XML) { await r.cancel(); throw new Error("planilha grande demais"); }
      partes.push(value);
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const x of partes) { out.set(x, o); o += x.length; }
    return new TextDecoder().decode(out);
  };
  const wb = await abrir("xl/workbook.xml");
  if (!wb) throw new Error("não é uma planilha .xlsx");
  const rels = new Map([...((await abrir("xl/_rels/workbook.xml.rels")) ?? "").matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)]
    .map((m) => [attr(m[0], "Id"), attr(m[0], "Target")] as const));
  const shared = [...((await abrir("xl/sharedStrings.xml")) ?? "").matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => textos(m[1] ?? ""));
  const out: Aba[] = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
    const alvo = rels.get(attr(m[0], "r:id")) ?? "";
    const xml = await abrir(alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo}`);
    if (xml) out.push({ nome: xmlTxt(attr(m[0], "name")), linhas: linhasDe(xml, shared) });
  }
  return out;
}

const attr = (tag: string, nome: string) => tag.match(new RegExp(`\\s${nome}="([^"]*)"`))?.[1] ?? "";
const xmlTxt = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
// texto de uma celula: junta os pedacos, sem os guias foneticos
const textos = (x: string) => xmlTxt([...x.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)].map((m) => m[1] ?? "").join(""));
const coluna = (ref: string) => { let c = 0; for (const ch of ref) { if (ch < "A" || ch > "Z") break; c = c * 26 + ch.charCodeAt(0) - 64; } return c - 1; };

function linhasDe(xml: string, shared: string[]): Celula[][] {
  const out: Celula[][] = [];
  for (const r of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const l: Celula[] = [];
    for (const c of (r[1] ?? "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const at = ` ${c[1]}`, corpo = c[2] ?? "";
      const tipo = attr(at, "t"), ref = attr(at, "r");
      const i = ref ? coluna(ref) : l.length;
      if (i < 0 || i > 200) continue;
      const v = corpo.match(/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ?? "";
      while (l.length < i) l.push("");
      l[i] = tipo === "inlineStr" ? textos(corpo) : tipo === "s" ? shared[Number(v)] ?? "" : tipo === "str" || tipo === "e" || tipo === "d" ? xmlTxt(v)
        : v !== "" && Number.isFinite(Number(v)) ? Number(v) : xmlTxt(v);
    }
    out.push(l);
  }
  return out;
}
