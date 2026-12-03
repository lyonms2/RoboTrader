// Busca dos melhores parametros do robo por moeda (so leitura, roda na maquina):
//   node .test-build/scripts/otimizaRobo.js saida.json
// Escolhe SO com o historico ate 07/2024 (mesmo corte das referencias em robotStats) e confere 07/2024 ate hoje.
import { writeFileSync } from "node:fs";
import { robotStats } from "../lib/robotStats";
import { DEFAULT_PARAMS, runStrategy, type Kline, type Params } from "../lib/strategy";

const DAY_MS = 86_400_000;
const CORTE = Date.UTC(2024, 6, 1);
const MOEDAS = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];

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
  return out.filter((x) => x[0] + DAY_MS <= Date.now());
}

/** Estatisticas num trecho, com os indicadores calculados no historico inteiro (sem "aquecer" de novo) */
function trecho(k: Kline[], p: Params, de: number, ate: number) {
  const st = runStrategy(k, p);
  const idx = k.map((x, i) => (x[0] >= de && x[0] < ate ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 90) return null;
  const s = robotStats(idx.map((i) => k[i]), idx.map((i) => st[i]));
  return s && { cagr: s.cagr, mdd: s.mdd, total: s.totalRet, bh: s.bhRet, bhMdd: s.bhMdd, trocas: s.count, acerto: s.win, anos: s.years };
}

const nota = (x: { cagr: number; mdd: number; trocas: number } | null) => (!x || x.trocas < 8 ? -Infinity : x.cagr / Math.max(0.1, -x.mdd));

async function main() {
  const grade: Params[] = [];
  for (const smaN of [100, 120, 150, 180, 200, 250])
    for (const buf of [0.5, 1, 2, 3, 4])
      for (const h of [50, 70, 100, 130, 160])
        for (const re of [false, true]) grade.push({ ...DEFAULT_PARAMS, sma: smaN, bufferPct: buf, hma: h, reentry: re });

  const res = [];
  for (const sym of MOEDAS) {
    const k = await historico(sym);
    const agora = k[k.length - 1][0] + DAY_MS;
    const linhas = grade.map((p) => ({ p: { sma: p.sma, buf: p.bufferPct, hma: p.hma, re: p.reentry }, dentro: trecho(k, p, 0, CORTE), fora: trecho(k, p, CORTE, agora), tudo: trecho(k, p, 0, agora) }));
    linhas.sort((a, b) => nota(b.dentro) - nota(a.dentro));
    // robustez: a nota media dos vizinhos (um passo para cada lado em cada parametro) tambem conta
    const atual = linhas.find((l) => l.p.sma === DEFAULT_PARAMS.sma && l.p.buf === DEFAULT_PARAMS.bufferPct && l.p.hma === DEFAULT_PARAMS.hma && !l.p.re)!;
    const atualRe = linhas.find((l) => l.p.sma === DEFAULT_PARAMS.sma && l.p.buf === DEFAULT_PARAMS.bufferPct && l.p.hma === DEFAULT_PARAMS.hma && l.p.re)!;
    const melhorTudo = [...linhas].sort((a, b) => (b.tudo?.total ?? -9) - (a.tudo?.total ?? -9))[0];
    res.push({ sym, dias: k.length, de: k[0][0], escolhida: linhas[0], top5: linhas.slice(0, 5), atual, atualRe, melhorTudo, rankAtual: linhas.indexOf(atual) + 1, total: linhas.length });
    const p = (v?: number) => (v === undefined ? "  -" : `${(v * 100).toFixed(0)}%`.padStart(6));
    const d = (l: (typeof linhas)[number], nome: string) => console.log(`  ${nome.padEnd(34)} dentro ${p(l.dentro?.cagr)}/ano queda ${p(l.dentro?.mdd)} | fora ${p(l.fora?.cagr)}/ano queda ${p(l.fora?.mdd)} trocas ${l.fora?.trocas ?? "-"} | tudo ${p(l.tudo?.total)}`);
    console.log(`${sym} (${k.length} dias, desde ${new Date(k[0][0]).toISOString().slice(0, 10)}) · segurar fora: ${p(atual.fora?.bh)} (queda ${p(atual.fora?.bhMdd)})`);
    d(atual, "atual (150/2%/100, sem reentrada)");
    d(atualRe, "atual com reentrada");
    for (const [i, l] of linhas.slice(0, 5).entries()) d(l, `${i + 1}º dentro: ${l.p.sma}/${l.p.buf}%/${l.p.hma}${l.p.re ? " +re" : ""}`);
    d(melhorTudo, `maior ROI total: ${melhorTudo.p.sma}/${melhorTudo.p.buf}%/${melhorTudo.p.hma}${melhorTudo.p.re ? " +re" : ""}`);
    console.log(`  a regra atual fica em ${linhas.indexOf(atual) + 1}º de ${linhas.length} no período de dentro`);
  }
  writeFileSync(process.argv[2] ?? "otimiza-robo.json", JSON.stringify(res, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
