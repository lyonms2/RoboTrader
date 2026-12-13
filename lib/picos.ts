// Leituras fora do comum da carteira cripto. Puro: sem tela e sem banco.

// 1) No grafico: um dia que pula para longe e volta no dia seguinte. Os vizinhos concordam entre si (ate 15%) e o dia destoa
//    dos dois em mais de 40%. Nao apaga nada: so separa, e a tela diz qual dia ficou de fora
export function separaPicos<T>(list: T[], valor: (x: T) => number): { ok: T[]; picos: T[] } {
  const ok: T[] = [], picos: T[] = [];
  list.forEach((x, i) => {
    const a = i > 0 ? valor(list[i - 1]) : null, b = i < list.length - 1 ? valor(list[i + 1]) : null, v = valor(x);
    const pico = a !== null && b !== null && a > 0 && b > 0 && Math.max(a, b, v) >= 100 // carteira pequena oscila muito em %
      && Math.abs(a - b) <= 0.15 * Math.max(a, b)
      && Math.min(Math.abs(v - a), Math.abs(v - b)) > 0.4 * Math.max(a, b);
    (pico ? picos : ok).push(x);
  });
  return { ok, picos };
}

// 2) Na leitura: um salto grande so entra no historico depois de se repetir por 2 horas. Deposito de verdade se confirma sozinho;
//    erro de preco ou posicao contada em dobro costuma sumir antes disso
export type Firme = { total: number; at: number }; // ultima leitura aceita
export type Salto = { total: number; at: number; de: number }; // leitura em espera: valor, quando apareceu e de quanto veio
type Leitura = { address: string; total: number; at: number; firme?: Firme | null; salto?: Salto | null };
const ESPERA = 2 * 3_600_000, MINIMO = 100; // carteiras de ate 100 dolares oscilam muito em %: nao segura
const longe = (a: number, b: number, p: number) => Math.abs(a - b) > p * Math.max(Math.abs(a), Math.abs(b));
export function conferirSalto(prev: Leitura | undefined, doc: Leitura): { firme: Firme; salto: Salto | null } {
  const nova = { total: doc.total, at: doc.at };
  if (!prev || prev.address !== doc.address) return { firme: nova, salto: null };
  const firme = prev.firme ?? { total: prev.total, at: prev.at };
  if (Math.max(doc.total, firme.total) < MINIMO || !longe(doc.total, firme.total, 0.4)) return { firme: nova, salto: null };
  const igual = prev.salto && !longe(doc.total, prev.salto.total, 0.1);
  if (igual && doc.at - prev.salto!.at >= ESPERA) return { firme: nova, salto: null }; // se manteve: e de verdade
  return { firme, salto: igual ? prev.salto! : { ...nova, de: firme.total } };
}

// O que mais mudou entre a leitura boa e a estranha, para achar a causa (preco, quantidade ou posicao repetida)
type Posicao = { app: string; chain: string; type: string; symbol: string; qty: number; value: number };
export type Mudou = { nome: string; de: number; para: number; qDe: number; qPara: number };
export function oQueMudou(antes: Posicao[], agora: Posicao[], n = 4): Mudou[] {
  const m = new Map<string, Mudou>();
  const soma = (l: Posicao[], v: "de" | "para", q: "qDe" | "qPara") => {
    for (const i of l) {
      const nome = `${i.symbol} (${[i.app, i.chain, i.type === "wallet" ? "" : i.type].filter(Boolean).join(", ")})`;
      const x = m.get(nome) ?? { nome, de: 0, para: 0, qDe: 0, qPara: 0 };
      x[v] += i.value;
      x[q] += i.qty;
      m.set(nome, x);
    }
  };
  soma(antes, "de", "qDe");
  soma(agora, "para", "qPara");
  return [...m.values()].filter((x) => Math.abs(x.para - x.de) >= 1).sort((a, b) => Math.abs(b.para - b.de) - Math.abs(a.para - a.de)).slice(0, n);
}

// Dolar digital comum vale perto de 1. Preco acima de 1,2 e erro da fonte: usa 1. Para baixo nao mexe (pode ser queda de verdade)
const COMUNS = new Set(["USDC", "USDC.E", "USDBC", "USDT", "USDT0", "DAI", "GHO", "PYUSD", "USDS", "LUSD", "FRAX", "CRVUSD", "FDUSD", "USDE"]);
export const valorEstavel = (symbol: string, qty: number, value: number) =>
  COMUNS.has(symbol.toUpperCase()) && qty > 0 && value / qty > 1.2 ? qty : value;
