// Filtro de acoes perenes (so o dono). O arquivo vem de scripts/perenes.py e fica so no banco dele: o repositorio e publico.
// E um filtro por regra fixa sobre dados publicos, nao recomendacao
export type Corte = "semdado" | "provento" | "prejuizo" | "instavel" | "divida" | "payout";
// vol: oscilacao ao ano em 12 meses; v60: nos ultimos 60 pregoes; liq: R$ mi/dia; pay: parte do lucro paga; inst: desvio/media de 5 lucros; div: divida liquida/patrimonio (null = nao se aplica)
export type Perene = { t: string; vol: number; v60: number; liq: number; pay: number | null; inst: number | null; div: number | null; tri: number | null; pagou: number; cortes: Corte[] };
export const SERIES = ["perenes", "ibovespa", "cdi"] as const;
export type Serie = (typeof SERIES)[number];
export type Resumo = { aa: number; seis: number; mes: number; queda: number };
export type PerenesDoc = {
  gerado: string; precos: string; trimestre: string; exercicio: number; corteInst: number; corteDiv: number; liqMin: number;
  revisao: { data: string; papeis: string[] }; lista: Perene[];
  teste: { de: string; ate: string; seisDe: string; giro: number; resumo: Record<Serie, Resumo>; anos: ({ a: number } & Record<Serie, number>)[]; meses: ({ m: string } & Record<Serie, number>)[] };
};
export const TOPO = 10;

// Confere o arquivo escolhido antes de gravar
export function lerPerenes(texto: string): PerenesDoc | null {
  try {
    const d = JSON.parse(texto) as PerenesDoc;
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v), dia = (v: unknown) => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v);
    const lista = Array.isArray(d.lista) && d.lista.length > 0 && d.lista.every((x) => /^[A-Z][A-Z0-9]{3}\d{1,2}$/.test(x.t) && num(x.vol) && num(x.v60) && num(x.liq) && num(x.pagou) && Array.isArray(x.cortes)
      && [x.pay, x.inst, x.div, x.tri].every((v) => v === null || num(v)));
    const teste = SERIES.every((s) => ["aa", "seis", "mes", "queda"].every((k) => num(d.teste.resumo[s][k as keyof Resumo]))) && d.teste.meses.length > 1 && [...d.teste.meses, ...d.teste.anos].every((m) => SERIES.every((s) => num(m[s])));
    return lista && teste && [d.gerado, d.precos, d.trimestre, d.revisao.data, d.teste.de, d.teste.ate, d.teste.seisDe].every(dia) && [d.corteInst, d.corteDiv, d.exercicio].every(num) && d.revisao.papeis.every((x) => typeof x === "string") ? d : null;
  } catch { return null; }
}
// Preco preso perto de uma oferta de compra tambem oscila pouco: sinal de conferir, nao de estabilidade
export const travado = (x: Perene) => x.v60 < x.vol * 0.6;

const n = (v: number, d = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
export function motivo(c: Corte, x: Perene, d: PerenesDoc): string {
  switch (c) {
    case "semdado": return "faltam dados na CVM para conferir a regra";
    case "provento": return `pagou em ${x.pagou} dos últimos 4 anos`;
    case "prejuizo": return `prejuízo de R$\u00a0${n(Math.abs(x.tri ?? 0))} mi no último trimestre`;
    case "instavel": return `entre os 10% de lucro mais instável (${n(x.inst ?? 0, 2)}; corte ${n(d.corteInst, 2)})`;
    case "divida": return (x.div ?? 0) >= 99 ? "patrimônio negativo" : `entre as 10% mais endividadas (dívida líquida de ${n(x.div ?? 0, 2)} do patrimônio; corte ${n(d.corteDiv, 2)})`;
    case "payout": return x.pay === null ? "sem lucro no último ano" : `pagou ${n(x.pay * 100)}% do lucro (mínimo 30%)`;
  }
}
export function ler(d: PerenesDoc, meus: string[], hoje = Date.now()) {
  const raiz = new Set(meus.map((t) => t.toUpperCase().slice(0, 4)));
  const ordem = [...d.lista].sort((a, b) => a.vol - b.vol).map((x) => ({ ...x, meu: raiz.has(x.t.slice(0, 4)), antes: d.revisao.papeis.indexOf(x.t) + 1 || null }));
  const passam = ordem.filter((x) => !x.cortes.length), cortadas = ordem.filter((x) => x.cortes.length);
  const topo = passam.slice(0, TOPO).map((x) => x.t);
  // quem saiu do topo: posicao de agora ou o motivo do corte
  const sairam = d.revisao.papeis.filter((t) => !topo.includes(t)).map((t) => {
    const p = passam.findIndex((x) => x.t === t), c = cortadas.find((x) => x.t === t);
    return { t, por: p >= 0 ? `agora em ${p + 1}º` : c ? motivo(c.cortes[0], c, d) : "fora das ações negociadas com a liquidez mínima" };
  });
  const a = d.teste.anos, venceu = (s: Serie) => a.filter((x) => x.perenes > x[s]).length;
  return { passam, cortadas, entraram: topo.filter((t) => !d.revisao.papeis.includes(t)), sairam, proxima: Number(d.revisao.data.slice(0, 4)) + 1,
    dias: Math.floor((hoje - Date.parse(`${d.precos}T12:00:00Z`)) / 86_400_000), anos: a.length, ibov: venceu("ibovespa"), cdi: venceu("cdi") };
}
