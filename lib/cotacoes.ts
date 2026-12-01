import type { FinQuote } from "./types";

// Cotacoes e proventos da B3: unico lugar que sabe de onde eles vem. Para trocar o fornecedor, basta outra "Fonte" aqui;
// as telas e as contas so conhecem FinQuote
export type Fonte = { nome: string; cotar: (ticker: string) => Promise<FinQuote> };

const UA = { "User-Agent": "Mozilla/5.0 (compatible; RoboTrader/1.0)" };
const YAHOO = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"];

type YahooMeta = {
  regularMarketPrice?: number; regularMarketChangePercent?: number; previousClose?: number; regularMarketTime?: number;
  longName?: string; shortName?: string; instrumentType?: string;
};
// Resposta do Yahoo (5 anos, por mes) -> FinQuote. "chartPreviousClose" NAO serve para a variacao do dia: com 5 anos de
// historico, ele e o preco de 5 anos atras. Sem a variacao do dia, fica null (a tela nao mostra)
export function lerYahoo(ticker: string, j: unknown, now = Date.now()): FinQuote {
  const res = (j as { chart?: { result?: { meta?: YahooMeta; events?: { dividends?: Record<string, { amount: number; date: number }> } }[] } })?.chart?.result?.[0];
  const m = res?.meta;
  if (!m?.regularMarketPrice) throw new Error(`${ticker}: sem cotacao`);
  const name = m.longName ?? m.shortName ?? ticker;
  const type: FinQuote["type"] = m.instrumentType === "ETF" || /indice|índice|ishares|\betf\b/i.test(name) ? "etf"
    : /imobili|\bfii\b/i.test(name) ? "fii" : "acao";
  const change = typeof m.regularMarketChangePercent === "number" ? m.regularMarketChangePercent / 100
    : m.previousClose ? m.regularMarketPrice / m.previousClose - 1 : null;
  const divs = Object.values(res?.events?.dividends ?? {}).filter((d) => d.amount > 0 && d.date > 0)
    .map((d) => ({ t: d.date * 1000, v: d.amount })).sort((a, b) => a.t - b.t);
  return { name, price: m.regularMarketPrice, change, type, at: (m.regularMarketTime ?? now / 1000) * 1000, divs, src: "Yahoo Finance" };
}

const yahoo: Fonte = {
  nome: "Yahoo Finance",
  async cotar(ticker) {
    let last = "";
    for (const base of YAHOO) {
      let r: Response;
      try {
        r = await fetch(`${base}/v8/finance/chart/${encodeURIComponent(ticker)}.SA?range=5y&interval=1mo&events=div`,
          { headers: UA, cache: "no-store", signal: AbortSignal.timeout(15_000) });
      } catch (e) {
        last = String(e);
        continue;
      }
      if (r.status === 404) throw new Error(`${ticker}: codigo nao encontrado na B3`);
      if (!r.ok) {
        last = `HTTP ${r.status}`;
        continue;
      }
      return lerYahoo(ticker, await r.json());
    }
    throw new Error(`${ticker}: ${yahoo.nome} indisponivel (${last})`);
  },
};

export const FONTE: Fonte = yahoo;
export const quote = (ticker: string) => FONTE.cotar(ticker);
