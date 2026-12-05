"use client";
import { useEffect, useState } from "react";
import { Badge, Fold } from "../ui";
import { performance } from "@/lib/performance";
import { desviosDoSinal, type Desvio } from "@/lib/desvios";
import { decide, PARAMS_MOEDA, paramsDe } from "@/lib/strategy";
import { health, referenceOf } from "@/lib/robotStats";
import { REGRA_VENDA, TESTE_VENDA_DESDE } from "@/lib/venda";
import { SYMBOLS, type AppConfig, type LatestDoc, type TradeDoc } from "@/lib/types";
import Chart from "../Chart";
import PerfChart from "../PerfChart";
import { type Prices } from "../usePrices";
import Note from "../Note";
import { ago, currentPrice, day, fmt, fmtPx, fmtQty, openPnl, pnlClass, signed } from "./util";

// Seu resultado real x a estrategia seguida a risca, desde a primeira operacao registrada
export function Performance({ cfg, latest, trades, prices }: { cfg: AppConfig; latest: LatestDoc[]; trades: TradeDoc[]; prices: Prices }) {
  if (!trades.length) return null;
  const perf = performance(cfg, latest, trades, prices.values);
  if (!perf)
    return (
      <section className="card">
        <h2>Real x estratégia</h2>
        <p className="muted small">Em Cripto, clique em &quot;Atualizar&quot; para carregar a série da estratégia.</p>
      </section>
    );
  const last = perf.points[perf.points.length - 1];
  const diff = last.real - last.strat;
  const pctOf = (v: number) => (perf.capital > 0 ? ` (${signed((v / perf.capital) * 100, 1)}%)` : "");
  return (
    <section className="card">
      <div className="card-head"><h2>Real x estratégia</h2><span className="muted small">desde {day(perf.start)}</span></div>
      <div className="summary perf">
        <div><span className="muted small">Seu resultado</span><b className={pnlClass(last.real)}>{signed(last.real)} USDT{pctOf(last.real)}</b></div>
        <div><span className="muted small">Estratégia a risca</span><b className={pnlClass(last.strat)}>{signed(last.strat)} USDT{pctOf(last.strat)}</b></div>
        <div><span className="muted small">Diferença</span><b className={pnlClass(diff)}>{signed(diff)} USDT</b></div>
      </div>
      <PerfChart points={perf.points} />
      <p className="legend small"><i className="k-real" /> seu resultado <i className="k-strat" /> estratégia a risca</p>
      <div className="perf-moedas">
        {perf.porMoeda.map((m) => {
          const dv = desviosDoSinal(latest.find((l) => l.symbol === m.symbol)?.events ?? [], trades.filter((t) => t.symbol === m.symbol), perf.start);
          return <MoedaReal key={m.symbol} symbol={m.symbol} real={m.real} strat={m.strat} desvios={dv} />;
        })}
      </div>
      <Note>
        A estratégia usa o capital configurado de cada moeda ({fmt(perf.capital)} USDT) e opera no fechamento das 21:00.
        A diferença mostra atraso, preço e tamanho diferentes dos sinais. Sem taxas e funding nos dois.
        {perf.clipped ? " As operações mais antigas que o gráfico (240 dias) entram no primeiro dia." : ""}
      </Note>
    </section>
  );
}

const LADO = { compra: "Compra", venda: "Venda" } as const;
function textoDesvio(x: Desvio): string {
  if (x.tipo === "nao_seguiu") return `${LADO[x.lado]} do sinal de ${day(x.t)} não foi feita`;
  if (x.tipo === "sem_sinal") return `${LADO[x.lado]} em ${day(x.t)} sem sinal do robô`;
  const quando = !x.atrasoDias ? "no dia" : `${x.atrasoDias} dia${x.atrasoDias > 1 ? "s" : ""} depois`;
  const c = x.custo ?? 0;
  const preco = Math.abs(c) < 0.0005 ? "no mesmo preço" : `${fmt(Math.abs(c) * 100, 1)}% mais ${(c > 0) === (x.lado === "compra") ? "caro" : "barato"}`;
  return `${LADO[x.lado]} do sinal de ${day(x.t)}: ${quando}, ${preco}`;
}

// Uma moeda no "Real x estrategia": o resultado de cada lado e o motivo da diferenca (sinal a sinal)
function MoedaReal({ symbol, real, strat, desvios }: { symbol: string; real: number; strat: number; desvios: Desvio[] }) {
  const coin = symbol.replace("USDT", "");
  const seg = desvios.filter((x) => x.tipo === "seguiu");
  const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
  const atraso = media(seg.map((x) => x.atrasoDias ?? 0));
  const custo = media(seg.map((x) => x.custo ?? 0));
  const nao = desvios.filter((x) => x.tipo === "nao_seguiu").length;
  const sem = desvios.filter((x) => x.tipo === "sem_sinal").length;
  const total = seg.length + nao;
  const motivos = [
    total ? `seguiu ${seg.length} de ${total} sinais` : "",
    seg.length ? `atraso médio de ${fmt(atraso, 1)} dia(s)` : "",
    seg.length && Math.abs(custo) >= 0.0005 ? `preço em média ${fmt(Math.abs(custo) * 100, 1)}% ${custo > 0 ? "pior" : "melhor"} que o do sinal` : "",
    sem ? `${sem} operação(ões) sem sinal` : "",
  ].filter(Boolean);
  return (
    <Fold title={coin} meta={`${signed(real - strat)} USDT`}>
      <p className="small">Seu resultado <b className={pnlClass(real)}>{signed(real)} USDT</b> · estratégia <b className={pnlClass(strat)}>{signed(strat)} USDT</b></p>
      {motivos.length > 0 && <p className="small muted">{motivos.join(" · ")}.</p>}
      {desvios.length > 0 ? (
        <ul className="events desvios">
          {desvios.slice(0, 8).map((x) => (
            <li key={`${x.tipo}${x.t}${x.lado}`} className={x.tipo === "seguiu" ? ((x.custo ?? 0) > 0.01 || (x.atrasoDias ?? 0) > 1 ? "warn" : "") : "neg"}>{textoDesvio(x)}</li>
          ))}
        </ul>
      ) : <p className="muted small">Nenhum sinal ou operação no período.</p>}
    </Fold>
  );
}

export const EVENT_LABEL = { entrada: "Compra", reentrada: "Reentrada", cheia: "Posição cheia", meia: "Reduz a metade", saida: "Venda" } as const;
export const pctFmt = (v: number, d = 1) => `${v > 0 ? "+" : ""}${fmt(v * 100, d)}%`;
// Preco de referencia com 2 casas (ou mais para moedas baratas): so para leitura, nao e quantidade
export const refPx = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: v >= 100 ? 2 : 4 });

const DIA_MS = 86_400_000;
/** O gatilho mais perto: comprado, a linha de saida; fora, a de entrada (que tambem pede a HMA subindo) */
export function gatilho(l: LatestDoc, reentry: boolean, price: number) {
  const p = paramsDe(l.symbol, reentry);
  const s = l.state;
  const dentro = s.expo > 0;
  const nivel = (s.sma ?? 0) * (1 + ((dentro ? -1 : 1) * p.bufferPct) / 100);
  const dist = price > 0 && nivel > 0 ? nivel / price - 1 : null; // negativo: o preco precisa cair ate la
  // o preco ja esta do outro lado da linha (o sinal muda no fechamento se ficar assim)
  const passou = dist !== null && (dentro ? dist >= 0 : dist <= 0);
  return { dentro, nivel, dist, passou, hmaSobe: !s.hmaDown, p };
}

const ESCALA = 0.2; // a barra enche nos ultimos 20% ate o gatilho
// Termometro: quanto falta para o sinal mudar
function Termometro({ l, reentry, price }: { l: LatestDoc; reentry: boolean; price: number }) {
  const g = gatilho(l, reentry, price);
  if (g.dist === null) return null;
  const longe = Math.abs(g.dist);
  const cheio = g.passou ? 1 : Math.max(0.03, 1 - Math.min(longe, ESCALA) / ESCALA);
  const alerta = g.passou || longe < 0.03;
  const linha = refPx(g.nivel);
  const texto = g.dentro
    ? g.passou ? `Preço abaixo da linha de saída (${linha}): se fechar assim, sai`
      : `Faltam ${fmt(longe * 100, 1)}% de queda para sair (${linha})${g.hmaSobe ? "" : `; a HMA ${g.p.hma} já está caindo`}`
    : g.passou ? (g.hmaSobe ? `Preço acima da linha de entrada (${linha}): se fechar assim, entra` : `Preço acima da linha de entrada (${linha}), mas falta a HMA ${g.p.hma} subir`)
      : `Faltam ${fmt(longe * 100, 1)}% de alta para entrar (${linha})${g.hmaSobe ? "" : ` e a HMA ${g.p.hma} subir`}`;
  return (
    <div className={`termo ${g.dentro ? "sai" : "entra"} ${alerta ? "perto" : ""}`}>
      <div className="termo-bar" aria-hidden><i style={{ width: `${Math.round(cheio * 100)}%` }} /></div>
      <span>{texto}</span>
    </div>
  );
}

function useAgora(ms = 30_000) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setT(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return t;
}

// Resumo no topo: as moedas lado a lado, o que pede acao hoje e quanto falta para o proximo fechamento
export function RoboResumo({ latest, cfg, prices, study }: { latest: LatestDoc[]; cfg: AppConfig; prices: Prices; study?: boolean }) {
  const agora = useAgora();
  if (!latest.length) return null;
  const falta = Math.floor(agora / DIA_MS) * DIA_MS + DIA_MS - agora;
  const hh = Math.floor(falta / 3_600_000), mm = Math.floor((falta % 3_600_000) / 60_000);
  const lista = [...latest].sort((a, b) => SYMBOLS.indexOf(a.symbol) - SYMBOLS.indexOf(b.symbol));
  return (
    <section className="card resumo-robo">
      <div className="card-head"><h2>Robô hoje</h2><span className="muted small">próximo fechamento em {hh}h{String(mm).padStart(2, "0")} (21:00)</span></div>
      <div className="resumo-grid">
        {lista.map((l) => {
          const params = paramsDe(l.symbol, cfg.reentry);
          const cur = currentPrice(l, prices);
          const capital = cfg.capitalUsdt * (cfg.weights[l.symbol] ?? 0);
          const pos = cfg.positions[l.symbol] ?? 0;
          const d = decide(l.state, capital, pos, params);
          const pd = l.preview?.state ? decide(l.preview.state, capital, pos, params) : null;
          const g = gatilho(l, cfg.reentry, cur.price);
          const acao = !study && d.qty > 0;
          const muda = !study && pd && pd.kind !== d.kind;
          return (
            <a key={l.symbol} href={`#robo-${l.symbol}`} className={`resumo-item ${acao ? "acao" : ""} ${muda ? "muda" : ""}`}>
              <span className="resumo-top"><b>{l.symbol.replace("USDT", "")}</b>
                <Badge tone={g.dentro ? "pos" : "neutral"}>{study ? (g.dentro ? "pela regra: dentro" : "pela regra: fora") : g.dentro ? "comprado" : "fora"}</Badge></span>
              {acao && <span className="resumo-acao" title={d.label}>{d.label.split(" - ")[0]}</span>}
              {muda && <span className="small warn" title={pd!.label}>prévia: {pd!.label.split(" - ")[0].toLowerCase()}</span>}
              <span className="small muted">
                {g.dist === null ? "" : g.passou ? (g.dentro ? "abaixo da linha de saída" : "acima da linha de entrada")
                  : `${g.dentro ? "sai" : "entra"} a ${pctFmt(g.dist)}`}
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}

// Card de uma moeda do robo: sinal oficial, previa, regras de saida/entrada, grafico e resultados com a saude da estrategia
export function AssetCard({ l, cfg, prices, study }: { l: LatestDoc; cfg: AppConfig; prices: Prices; study?: boolean }) {
  const s = l.state;
  const params = paramsDe(l.symbol, cfg.reentry);
  const cur = currentPrice(l, prices);
  const pnl = openPnl(cfg, l.symbol, cur.price);
  const avg = cfg.avgPrice?.[l.symbol] ?? 0;
  const coin = l.symbol.replace("USDT", "");
  const capital = cfg.capitalUsdt * (cfg.weights[l.symbol] ?? 0);
  const pos = cfg.positions[l.symbol] ?? 0;
  const d = decide(s, capital, pos, params);
  const tone = d.kind === "VENDER_TUDO" || d.kind === "VENDER_PARTE" ? "sell" : d.qty > 0 ? "buy" : "hold";
  const buf = params.bufferPct / 100;
  const ps = l.preview?.state;
  const pd = ps ? decide(ps, capital, pos, params) : null;
  const closeAt = s.t + 86_400_000; // o candle fecha 24 h depois de abrir (00:00 UTC = 21:00 de Brasilia)
  const when = new Date(closeAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const sma = s.sma ?? 0;
  const dist = (lvl: number) => (cur.price > 0 ? pctFmt(lvl / cur.price - 1) : "");
  const inMarket = s.expo > 0;
  const stats = l.stats ?? null;
  const ref = referenceOf(l.symbol, cfg.reentry);
  const h = stats ? health(stats, ref) : null;

  return (
    <section className="card asset asset-v2" id={`robo-${l.symbol}`}>
      <div className="asset-head">
        <h2>{coin}</h2>
        <Badge tone={inMarket ? "pos" : "neutral"}>{inMarket ? `comprado ${fmt(s.expo * 100, 0)}%` : "fora do mercado"}</Badge>
        <div className="price-now"><b>{fmtPx(cur.price)}</b><span className="muted small">{cur.live ? "ao vivo" : `recálculo ${ago(cur.at)}`}</span></div>
      </div>
      <p className="regra-moeda small muted">
        Regra do {coin}: SMA {params.sma} ±{fmt(params.bufferPct, params.bufferPct % 1 ? 1 : 0)}% · HMA {params.hma}
        {PARAMS_MOEDA[l.symbol] ? " · ajustada para esta moeda (03/12/2026)" : " · regra padrão"}
      </p>

      {study ? (
        <div className="signal hold">
          <span className="signal-tag">Estudo - fechamento de {when}</span>
          <b>{inMarket ? "Pela regra, estaria comprado" : "Pela regra, estaria fora"}</b>
        </div>
      ) : (
      <div className={`signal ${tone}`}>
        <span className="signal-tag">Sinal oficial - fechamento de {when} - vale até o próximo fechamento</span>
        <b>{d.label}</b>
        {d.qty > 0 && <span>{fmtQty(d.qty)} {coin} (~${fmt(d.qty * s.close)})</span>}
      </div>
      )}
      {!study && pd && ps && (
        <div className={`preview-box ${pd.kind !== d.kind ? "changes" : ""}`}>
          <span className="signal-tag">Prévia (não é sinal): se o candle de hoje fechasse agora a {fmtPx(ps.close)}</span>
          {pd.kind !== d.kind ? <Badge tone="warn">mudaria para: {pd.label}</Badge> : <span className="muted">sem mudança</span>}
        </div>
      )}

      {!study && pos > 0 && (
        <div className="pos-row">
          <span>Sua posição: <b>{fmtQty(pos)} {coin}</b> (~${fmt(pos * cur.price)})</span>
          <span className={pnlClass(pnl.usdt)}>{avg > 0 ? `${signed(pnl.usdt)} (${signed(pnl.pct, 1)}%)` : <span className="muted">sem preço médio</span>}</span>
        </div>
      )}

      {!study && l.venda && REGRA_VENDA[l.symbol] && (
        <div className="venda-teste">
          <span className="signal-tag">Modo de teste: venda nas quedas (não é sinal, ninguém é avisado)</span>
          <b>{l.venda.hoje < 0 ? `Pela regra de teste, estaria vendido ${fmt(-l.venda.hoje * 100, 0)}%` : "Pela regra de teste, sem venda"}</b>
          <span className="small muted">Vende abaixo da SMA {REGRA_VENDA[l.symbol].sma} − {REGRA_VENDA[l.symbol].folga}% com a HMA {REGRA_VENDA[l.symbol].hma} caindo e a SMA 200 em queda · meia mão.
            Desde {new Date(TESTE_VENDA_DESDE).toLocaleDateString("pt-BR", { timeZone: "UTC" })}: {l.venda.desde.dias ? `${pctFmt(l.venda.desde.ret)} em ${l.venda.desde.dias} ${l.venda.desde.dias === 1 ? "dia" : "dias"} (vendido em ${l.venda.desde.vendido})` : "começa no próximo fechamento"}.</span>
        </div>
      )}

      <Termometro l={l} reentry={cfg.reentry} price={cur.price} />

      <div className="rules">
        <span className="small muted">{inMarket ? "Saídas (qualquer uma vale, no fechamento):" : "Para entrar (no fechamento):"}</span>
        <ul>
          {inMarket ? (
            <>
              <li><span>Fechar abaixo da SMA {params.sma} - {fmt(params.bufferPct, 0)}%</span><b>{refPx(sma * (1 - buf))}</b><i className="muted small">{dist(sma * (1 - buf))}</i></li>
              <li><span>HMA {params.hma} virar para baixo</span><b className={s.hmaDown ? "warn" : "pos"}>{s.hmaDown ? "caindo" : "subindo"}</b><i /></li>
              {s.stop !== null && <li><span>Fechar abaixo do stop da reentrada</span><b>{refPx(s.stop)}</b><i className="muted small">{dist(s.stop)}</i></li>}
            </>
          ) : (
            <>
              <li><span>Fechar acima da SMA {params.sma} + {fmt(params.bufferPct, 0)}%</span><b>{refPx(sma * (1 + buf))}</b><i className="muted small">{dist(sma * (1 + buf))}</i></li>
              <li><span>e a HMA {params.hma} subindo</span><b className={s.hmaDown ? "warn" : "pos"}>{s.hmaDown ? "caindo" : "subindo"}</b><i /></li>
              {cfg.reentry && <li><span>ou repique na SMA (meia posição)</span><b>{refPx(sma)}</b><i className="muted small">{dist(sma)}</i></li>}
            </>
          )}
        </ul>
      </div>

      <Fold title="Gráfico" defaultOpen>
        <Chart chart={l.chart} />
        <p className="legend small"><i className="k-close" /> preço <i className="k-sma" /> SMA {params.sma} <i className="k-hma" /> HMA {params.hma} <i className="k-band" /> comprado
          <span className="mk-leg in">▲</span> entrada <span className="mk-leg out">▼</span> saída</p>
      </Fold>

      {stats && h && (
        <Fold title="Resultados do robô" meta={h.label} count={h.level === "bad" ? 1 : undefined} countTone="neg" defaultOpen={h.level === "bad"}>
        <div className="results">
          {h.reasons.length > 0 && <ul className="alerts small">{h.reasons.map((r) => <li key={r} className={h.level === "bad" ? "error" : "warn"}>{r}</li>)}</ul>}
          <div className="stat-grid">
            <div><span>Robô</span><b className={pnlClass(stats.totalRet)}>{pctFmt(stats.totalRet, 0)}</b><small>só segurar {pctFmt(stats.bhRet, 0)}</small></div>
            <div><span>Pior queda</span><b>{pctFmt(stats.mdd, 0)}</b><small>só segurar {pctFmt(stats.bhMdd, 0)}{ref ? ` - teste ${pctFmt(ref.mdd, 0)}` : ""}</small></div>
            <div><span>Queda agora</span><b className={stats.curDD < -0.1 ? "warn" : ""}>{pctFmt(stats.curDD, 0)}</b><small>{stats.daysUnderwater} dias sem novo pico</small></div>
            <div><span>12 meses</span><b className={pnlClass(stats.last12?.strat ?? 0)}>{stats.last12 ? pctFmt(stats.last12.strat, 0) : "-"}</b>
              <small>{stats.last12 ? `só segurar ${pctFmt(stats.last12.bh, 0)}` : ""}</small></div>
            <div><span>Trades</span><b>{stats.count}</b><small>acerto {fmt(stats.win * 100, 0)}%{ref ? ` (teste ${fmt(ref.win * 100, 0)}%)` : ""}</small></div>
            <div><span>Ganho / perda média</span><b>{pctFmt(stats.avgWin, 0)} / {pctFmt(stats.avgLoss, 1)}</b>
              <small>perdas seguidas: {stats.streakNow} (max {stats.streakMax}{ref ? `, teste ${ref.streak}` : ""})</small></div>
          </div>
          <ul className="events trades">
            {stats.trades.slice(0, 6).map((t) => (
              <li key={t.entry}>
                <div className="ev-top">
                  <span className="muted">{day(t.entry)} - {t.exit ? day(t.exit) : "aberto"}</span>
                  <span className="muted small">{t.days} dias</span>
                  <span className={`ev-ret ${pnlClass(t.ret)}`}>{pctFmt(t.ret)}</span>
                </div>
              </li>
            ))}
          </ul>
          <Note>
            Desde {day(stats.since)} ({fmt(stats.years, 1)} anos de gráficos disponíveis), seguindo o robô a risca com a fatia cheia, a vista e 0,1% de taxa.
            &quot;Teste&quot; = backtest até 07/2024. A estratégia para de fazer sentido se a queda ou as perdas seguidas passarem bem do teste.
          </Note>
        </div>
        </Fold>
      )}

      <details className="history">
        <summary className="small">Detalhes e histórico de sinais ({l.events?.length ?? 0})</summary>
        <dl>
          <dt>Fechamento do candle</dt><dd>{fmtPx(s.close)}</dd>
          <dt>SMA {params.sma}</dt><dd>{fmtPx(sma)} ({fmt(((s.close / (sma || s.close)) - 1) * 100, 1)}%)</dd>
          <dt>HMA {params.hma}</dt><dd className={s.hmaDown ? "warn" : ""}>{s.hmaDown ? "caindo" : "subindo"}{s.turnDown ? " (virou hoje)" : ""}</dd>
          <dt>Volatilidade 30d</dt><dd>{fmt((s.vol ?? 0) * 100, 0)}% ao ano</dd>
          <dt>Exposição alvo</dt><dd>{fmt(s.expo * 100, 0)}% = {fmtQty(d.targetQty)} {coin}</dd>
          <dt>Fatia do robô</dt><dd>${fmt(capital)}</dd>
        </dl>
        {l.events?.length ? (
          <ul className="events">
            {[...l.events].reverse().map((e) => (
              <li key={e.t}>
                <div className="ev-top">
                  <span className="muted">{day(e.t)}</span>
                  <b className={e.kind === "saida" || e.kind === "meia" ? "neg" : "pos"}>{EVENT_LABEL[e.kind]}</b>
                  <span>{fmtPx(e.price)}</span>
                  {e.ret !== null && <span className={`ev-ret ${pnlClass(e.ret)}`}>{signed(e.ret * 100, 1)}%</span>}
                </div>
                <div className="muted small">{e.reason}</div>
              </li>
            ))}
          </ul>
        ) : null}
        <Note>% na venda = variação do preço desde a entrada (sem o tamanho da posição).</Note>
      </details>
    </section>
  );
}
