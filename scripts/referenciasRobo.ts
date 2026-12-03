// Referencias do backtest (REF em lib/robotStats.ts) com os parametros de cada moeda, so com o historico ate 07/2024:
//   node .test-build/scripts/referenciasRobo.js
import { robotStats } from "../lib/robotStats";
import { paramsDe, runStrategy, type Kline } from "../lib/strategy";

const DAY_MS = 86_400_000;
const CORTE = Date.UTC(2024, 6, 1);

async function historico(symbol: string): Promise<Kline[]> {
  const out: Kline[] = [];
  let ini = Date.UTC(2017, 0, 1);
  for (let k = 0; k < 20; k++) {
    const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1d&limit=1000&startTime=${ini}`, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`Binance respondeu ${r.status} para ${symbol}`);
    const rows = (await r.json()) as unknown[][];
    if (!rows.length) break;
    out.push(...rows.map((x) => [Number(x[0]), Number(x[1]), Number(x[2]), Number(x[3]), Number(x[4])] as Kline));
    ini = Number(rows[rows.length - 1][0]) + DAY_MS;
    if (rows.length < 1000) break;
  }
  return out;
}

async function main() {
  const r2 = (v: number) => Math.round(v * 100) / 100, r3 = (v: number) => Math.round(v * 1000) / 1000;
  for (const sym of ["BTCUSDT", "ETHUSDT", "SOLUSDT"]) {
    const k = (await historico(sym)).filter((x) => x[0] < CORTE);
    const ref = (re: boolean) => {
      const s = robotStats(k, runStrategy(k, paramsDe(sym, re)))!;
      return `{ mdd: ${r2(s.mdd)}, win: ${r2(s.win)}, avgLoss: ${r3(s.avgLoss)}, streak: ${s.streakMax}, underwater: ${s.uwMax}, cagr: ${r2(s.cagr)} }`;
    };
    console.log(`  ${sym}: { off: ${ref(false)},\n    on: ${ref(true)} },`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
