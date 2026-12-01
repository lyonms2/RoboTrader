// Contas de proventos por cota (t = data ex, v = R$ por cota). Puro: sem tela e sem rede
export type Div = { t: number; v: number };
const DAY = 86_400_000;
const ANO = 365 * DAY;
// Dia e mes no horario de Brasilia
const diaBR = (t: number) => new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
const mesBR = (t: number) => diaBR(t).slice(0, 7);

export const ACIMA_DO_PADRAO = 1.5; // acima de 1,5x a mediana dos 3 anos anteriores
const soma = (divs: Div[], de: number, ate: number) => divs.filter((d) => d.t > de && d.t <= ate).reduce((s, d) => s + d.v, 0);

// 12 meses por cota e o "ritmo normal". Se os ultimos 12 meses passam de 1,5x a mediana dos 3 anos anteriores, o excesso nao vira
// renda esperada: o ritmo usado e a mediana. Sem 3 anos com pagamento, nao da para falar em padrao: usa os 12 meses como estao
export function ritmo(divs: Div[], now = Date.now()) {
  const ano = soma(divs, now - ANO, now);
  const antes = [1, 2, 3].map((k) => soma(divs, now - (k + 1) * ANO, now - k * ANO)).sort((a, b) => a - b);
  const mediana = antes[0] > 0 ? antes[1] : null;
  const fora = mediana !== null && ano > mediana * ACIMA_DO_PADRAO;
  return { ano, mediana, fora, normal: fora ? mediana! : ano, vezes: mediana ? ano / mediana : null };
}

// Teve direito: comprado ate a vespera da data ex. No proprio dia ex ja nao recebe
export const teveDireito = (since: number, t: number) => diaBR(t) > diaBR(since);

// Estimativa do recebido em 12 meses: so depois da compra, com a quantidade de hoje. Sem data da compra = null (nao da para saber)
export function recebido12m(divs: Div[], since: number | undefined, qty: number, now = Date.now()) {
  if (!since) return null;
  const list = divs.filter((d) => d.t > now - ANO && d.t <= now && teveDireito(since, d.t));
  return { total: list.reduce((s, d) => s + d.v, 0) * qty, pagamentos: list.length, ts: list.map((d) => d.t), list: list.map((d) => ({ m: mesBR(d.t), v: d.v * qty })) };
}

// Meses que a janela de 365 dias toca, do mais antigo ao atual (12 ou 13)
export function mesesDaJanela(now = Date.now()) {
  const out: string[] = [];
  const fim = mesBR(now);
  for (let m = mesBR(now - ANO); m <= fim; ) {
    out.push(m);
    const [y, k] = m.split("-").map(Number);
    m = k === 12 ? `${y + 1}-01` : `${y}-${String(k + 1).padStart(2, "0")}`;
  }
  return out;
}
