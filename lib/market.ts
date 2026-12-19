import type { Kline } from "./strategy";

const DAY_MS = 86_400_000;

// Candles diarios do spot da Binance (dados publicos, sem chave).
// A Bybit bloqueia IPs dos EUA (onde rodam os servidores da Vercel); os sinais sao identicos nas duas fontes.
// closed = so candles fechados (o sinal oficial); open = candle de hoje ainda em formacao (para a previa).
export async function fetchDaily(symbol: string): Promise<{ closed: Kline[]; open: Kline | null }> {
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=1000`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Binance respondeu ${res.status} para ${symbol}`);
  const rows = ((await res.json()) as unknown[][]).map(
    (r) => [Number(r[0]), Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4])] as Kline,
  );
  const now = Date.now();
  const closed = rows.filter((r) => r[0] + DAY_MS <= now);
  const last = rows[rows.length - 1];
  return { closed, open: last && last[0] + DAY_MS > now ? last : null };
}

// Candles de 1 hora (os ultimos 1.000, ~41 dias), em ordem; o ultimo pode estar aberto. Usado pelo day trade no papel.
export const fetchHourly = (symbol: string) => fetchVelas(symbol, "1h");
// Candles de 4 horas (os ultimos 1.000, ~166 dias), em ordem; o ultimo pode estar aberto. Usado pela estrategia de 4 horas no papel.
export const fetch4h = (symbol: string) => fetchVelas(symbol, "4h");

async function fetchVelas(symbol: string, intervalo: "1h" | "4h"): Promise<Kline[]> {
  const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${intervalo}&limit=1000`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Binance respondeu ${res.status} para ${symbol} (${intervalo})`);
  return ((await res.json()) as unknown[][]).map((r) => [Number(r[0]), Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4])] as Kline);
}
