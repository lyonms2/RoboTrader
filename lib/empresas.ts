// Dados das companhias abertas (CVM), gerados por scripts/cvm.mjs em public/dados/empresas.json. So fatos: nada de nota ou ranking
// ano -> [dividendos e JCP pagos, lucro, caixa das operacoes, divida liquida, "c" se veio do consolidado], em R$ milhoes; null = sem dado
export type AnoCvm = [number | null, number | null, number | null, number | null, "c"?];
export type Empresa = { n: string; s: string; f?: 1; tk: string[]; a: Record<string, AnoCvm> };
export type BaseCvm = { gerado: string; fonte: string; licenca: string; empresas: Empresa[] };

// pelo codigo; se a companhia nao cadastrou aquele codigo, pela raiz (KLBN4 -> KLBN11)
export function acharEmpresa(b: BaseCvm | null, tk: string): Empresa | null {
  if (!b) return null;
  const t = tk.toUpperCase();
  const n = Number(t.slice(4));
  if (!((n >= 3 && n <= 8) || n === 11)) return null; // BDR nao e companhia daqui
  const certo = b.empresas.find((e) => e.tk.includes(t));
  if (certo) return certo;
  // 11 sem cadastro pode ser FII ou ETF: nao arrisca pela raiz
  return n === 11 ? null : b.empresas.find((e) => e.tk.some((x) => x.slice(0, 4) === t.slice(0, 4))) ?? null;
}

export const FORA = 1.5; // mesma regra dos proventos por cota
const mediana = (l: number[]) => { const s = [...l].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export type AnoLido = { ano: number; div: number | null; lucro: number | null; op: number | null; dl: number | null; parte: number | null };
export function analisar(e: Empresa) {
  const anos: AnoLido[] = Object.entries(e.a).map(([y, v]) => ({
    ano: Number(y), div: v[0], lucro: v[1], op: v[2], dl: v[3],
    parte: v[0] !== null && v[1] !== null && v[1] > 0 ? v[0] / v[1] : null, // com prejuizo a parte do lucro nao se calcula
  })).sort((a, b) => a.ano - b.ano).slice(-10);
  const com = anos.filter((a) => a.div !== null);
  const pagos = com.filter((a) => a.div! > 0);
  // quedas: pagou menos de 70% do ano anterior
  let quedas = 0;
  for (let i = 1; i < com.length; i++) if (com[i].ano === com[i - 1].ano + 1 && com[i - 1].div! > 0 && com[i].div! < com[i - 1].div! * 0.7) quedas++;
  const u = anos.at(-1) ?? null;
  // padrao: mediana dos 4 anos anteriores (pelo menos 3 com pagamento)
  const antes = u ? anos.filter((a) => a.ano < u.ano && a.ano >= u.ano - 4 && a.div !== null && a.div > 0).map((a) => a.div!) : [];
  const med = antes.length >= 3 ? mediana(antes) : null;
  const vezes = u?.div && med ? u.div / med : null;
  const partes = anos.slice(-5).map((a) => a.parte).filter((x): x is number => x !== null);
  return {
    anos, ultimo: u, nAnos: com.length, nPagos: pagos.length, quedas, mediana: med, vezes,
    fora: vezes !== null && vezes > FORA,
    maisQueLucro: !!u?.parte && u.parte > 1,
    semLucro: !!u && !!u.div && u.lucro !== null && u.lucro <= 0,
    parou: !!u && u.div === 0 && pagos.length > 0,
    parteMediana: partes.length >= 3 ? mediana(partes) : null,
    consolidado: Object.values(e.a).some((v) => v[4] === "c"),
  };
}

let pedido: Promise<BaseCvm | null> | null = null;
export function carregarCvm(): Promise<BaseCvm | null> {
  const demo = typeof location !== "undefined" && location.pathname === "/demo" ? (window as { demoCvm?: BaseCvm }).demoCvm : undefined;
  if (demo) return Promise.resolve(demo);
  pedido ??= fetch("/dados/empresas.json").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<BaseCvm>; })
    .catch(() => { pedido = null; return null; }); // sem internet: tenta de novo na proxima vez
  return pedido;
}
