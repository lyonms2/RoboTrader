import { adminDb } from "./firebaseAdmin";
import { fetchDaily } from "./market";
import { decide, paramsDe, runStrategy, signalChanges, signalEvents } from "./strategy";
import { curvaMoeda } from "./carteiraRobo";
import { vendaDesde, vendaExpo } from "./venda";
import { DEFAULT_CONFIG, SYMBOLS, type AppConfig, type LatestDoc, type LighterSyncDoc, type WalletDoc } from "./types";
import { syncLighter } from "./lighter";
import { effectiveConfig } from "./positions";
import { refreshWallet } from "./wallet";
import { robotStats } from "./robotStats";
import { refreshCandidates } from "./candidates";
import { refreshFinance } from "./finance";
import { snapshotNetWorth } from "./patrimonioServer";
import { refreshFichas } from "./fichas";
import { refreshDayTrade } from "./daytradeServer";
import { refreshQuatro } from "./quatroServer";
import { isEvmAddress, walletAddresses } from "./addresses";

const CHART_DAYS = 240;
// Trava contra chamadas repetidas: o agendador roda a cada 15 min; abaixo disso o calculo e ignorado
const MIN_INTERVAL_MS = 5 * 60_000;

async function telegram(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text }),
  });
}

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

// Calcula o sinal oficial (candles fechados) e a previa (candle de hoje como se fechasse agora) de cada ativo,
// grava latest/{ativo} e history/{ativo}_{data} e avisa no Telegram uma unica vez por candle.
// force = botao "Recalcular agora" (ignora a trava de frequencia).
// fichas = false quando quem chama ja vai atualizar as fichas (botao "Atualizar tudo")
export async function runJob({ force, fichas: withFichas = true }: { force: boolean; fichas?: boolean }) {
  const db = adminDb();
  const now = Date.now();
  const runRef = db.doc("meta/run");
  const allowed = await db.runTransaction(async (tx) => {
    const last = ((await tx.get(runRef)).data()?.lastRun as number | undefined) ?? 0;
    if (!force && now - last < MIN_INTERVAL_MS) return false;
    tx.set(runRef, { lastRun: now }, { merge: true });
    return true;
  });
  if (!allowed) return { skipped: true, results: [] };

  const cfgSnap = await db.doc("config/main").get();
  const cfg: AppConfig = { ...DEFAULT_CONFIG, ...(cfgSnap.data() as Partial<AppConfig> | undefined) };
  // Ativo novo (ex.: SOL adicionada depois): entra com o peso padrao e posicao zero; ajuste no painel
  const missing = SYMBOLS.filter((s) => cfg.weights[s] === undefined);
  for (const s of missing) {
    cfg.weights = { ...cfg.weights, [s]: DEFAULT_CONFIG.weights[s] };
    cfg.positions = { ...cfg.positions, [s]: cfg.positions[s] ?? 0 };
  }
  if (!cfgSnap.exists || missing.length) await db.doc("config/main").set(cfg);
  // Lighter: posicoes e operacoes automaticas (API publica). Uma falha aqui nao impede os sinais.
  let lighter: unknown = null;
  const evm = walletAddresses(cfg).find(isEvmAddress);
  if (cfg.lighter?.enabled && evm) {
    try {
      lighter = await syncLighter(evm, cfg.lighter.since);
    } catch (e) {
      lighter = { error: String(e) };
    }
  }
  // Carteiras on-chain: no maximo a cada 30 min (o botao do painel le na hora)
  let wallet: unknown = null;
  try {
    wallet = await refreshWallet({ force: false });
  } catch (e) {
    wallet = { error: String(e) };
  }
  const data = Object.fromEntries(await Promise.all(SYMBOLS.map(async (s) => [s, await fetchDaily(s)] as const)));
  const [syncSnap, walletSnap] = await Promise.all([db.doc("sync/lighter").get(), db.doc("wallet/main").get()]);
  const px = Object.fromEntries(SYMBOLS.map((s) => [s, data[s].closed[data[s].closed.length - 1]?.[4] ?? 0]));
  const eff = effectiveConfig(cfg, syncSnap.data() as LighterSyncDoc | undefined, walletSnap.data() as WalletDoc | undefined, px);
  const notifyRef = db.doc("meta/notify");
  const notified = ((await notifyRef.get()).data() ?? {}) as Record<string, string>;
  const official: string[] = [];
  const forming: string[] = [];
  const results: { symbol: string; label: string; qty: number; day: string; preview: string | null }[] = [];

  for (const symbol of SYMBOLS) {
    const { closed, open } = data[symbol];
    const params = paramsDe(symbol, cfg.reentry);
    const states = runStrategy(closed, params);
    const s = states[states.length - 1];
    const capital = eff.capitalUsdt * (cfg.weights[symbol] ?? 0); // capital do nucleo
    const pos = eff.positions[symbol] ?? 0;
    const decision = decide(s, capital, pos, params);
    const pStates = open ? runStrategy([...closed, open], params) : null;
    const ps = pStates ? pStates[pStates.length - 1] : null;
    const pDecision = ps ? decide(ps, capital, pos, params) : null;
    const tail = states.slice(-CHART_DAYS);
    const venda = vendaExpo(closed, symbol); // modo de teste
    const doc: LatestDoc = {
      symbol,
      state: s,
      decision,
      changes: signalChanges(states),
      events: signalEvents(states),
      stats: robotStats(closed, states),
      chart: {
        t: tail.map((x) => x.t),
        close: tail.map((x) => x.close),
        sma: tail.map((x) => x.sma),
        hma: tail.map((x) => x.hma),
        on: tail.map((x) => x.expo > 0),
        expo: tail.map((x) => x.expo),
      },
      preview: ps && pDecision ? { state: ps, decision: pDecision } : null,
      curva: curvaMoeda(closed, states, 7, venda),
      venda: { expo: venda.slice(-CHART_DAYS), hoje: venda[venda.length - 1] ?? 0, desde: vendaDesde(closed, venda) },
      updatedAt: now,
    };
    const day = dayOf(s.t);
    await db.doc(`latest/${symbol}`).set(doc);
    await db.doc(`history/${symbol}_${day}`).set({ symbol, day, state: s, decision, position: pos });
    results.push({ symbol, label: decision.label, qty: decision.qty, day, preview: pDecision?.label ?? null });

    // Sinal oficial: avisa uma vez por candle fechado
    const offKey = `${day}:${decision.kind}`;
    if (decision.qty > 0 && notified[symbol] !== offKey) {
      official.push(`${symbol}: ${decision.label} ${decision.qty.toFixed(4)}`);
      notified[symbol] = offKey;
    }
    // Sinal em formacao (opcional): avisa uma vez por dia se o candle de hoje, fechando agora, mudaria a acao
    if (process.env.TELEGRAM_PREVIEW_ALERTS === "1" && ps && pDecision && pDecision.qty > 0 && pDecision.kind !== decision.kind) {
      const key = `${dayOf(ps.t)}:${pDecision.kind}`;
      if (notified[`${symbol}_preview`] !== key) {
        forming.push(`${symbol}: se fechar agora -> ${pDecision.label} (preco ${ps.close.toFixed(2)})`);
        notified[`${symbol}_preview`] = key;
      }
    }
  }

  if (official.length) {
    await telegram(`Robo de sinais - SINAL OFICIAL (candle ${results[0].day})\n${official.join("\n")}\n\nNao e recomendacao de investimento.`);
  }
  if (forming.length) {
    await telegram(`Robo de sinais - sinal EM FORMACAO (o candle ainda nao fechou; pode mudar ate 21:00)\n${forming.join("\n")}`);
  }
  // Day trade no papel (so registra e avisa). Uma falha aqui nao impede os sinais
  let daytrade: unknown = null;
  let avisosDt: string[] = [];
  try {
    avisosDt = await refreshDayTrade(db, Object.fromEntries(SYMBOLS.map((s) => [s, data[s].closed])), now, notified);
    daytrade = { avisos: avisosDt.length };
    if (avisosDt.length) await telegram(`${avisosDt.join("\n")}\n\nNenhum dinheiro foi usado. Nao e recomendacao de investimento.`);
  } catch (e) {
    daytrade = { error: String(e) };
  }
  // Estrategia de 4 horas no papel: separada, para uma falha nao parar a outra
  let quatro: unknown = null;
  let avisosQ: string[] = [];
  try {
    avisosQ = await refreshQuatro(db, now, notified);
    quatro = { avisos: avisosQ.length };
    if (avisosQ.length) await telegram(`${avisosQ.join("\n")}\n\nNenhum dinheiro foi usado. Nao e recomendacao de investimento.`);
  } catch (e) {
    quatro = { error: String(e) };
  }
  if (official.length || forming.length || avisosDt.length || avisosQ.length) await notifyRef.set(notified);
  let fichas: unknown = null;
  try {
    if (withFichas) fichas = await refreshFichas({ force: false, strategy: SYMBOLS.map((s) => s.replace("USDT", "")) });
  } catch (e) {
    fichas = { error: String(e) };
  }
  let candidates: unknown = null;
  if (withFichas) {
    try {
      candidates = await refreshCandidates({ force: false });
    } catch (e) {
      candidates = { error: String(e) };
    }
  }
  // Financas (cotacoes, CDI, Tesouro): pelo agendador, no maximo a cada 6 h
  let finance: unknown = null;
  if (withFichas) {
    try {
      finance = await refreshFinance({ force: false });
    } catch (e) {
      finance = { error: String(e) };
    }
  }
  let patrimonio: unknown = null;
  try {
    patrimonio = await snapshotNetWorth();
  } catch (e) {
    patrimonio = { error: String(e) };
  }
  return { skipped: false, results, wallet, lighter, daytrade, quatro, fichas, candidates, finance, patrimonio };
}
