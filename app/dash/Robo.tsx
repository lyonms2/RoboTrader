"use client";
import { Fold } from "../ui";
import { performance } from "@/lib/performance";
import { desviosDoSinal, type Desvio } from "@/lib/desvios";
import type { AppConfig, LatestDoc, TradeDoc } from "@/lib/types";
import PerfChart from "../PerfChart";
import { type Prices } from "../usePrices";
import Note from "../Note";
import { day, fmt, pnlClass, signed } from "./util";

// Seu resultado real x a estrategia seguida a risca, desde a primeira operacao registrada
export function Performance({ cfg, latest, trades, prices }: { cfg: AppConfig; latest: LatestDoc[]; trades: TradeDoc[]; prices: Prices }) {
  if (!trades.length) return null;
  const perf = performance(cfg, latest, trades, prices.values);
  if (!perf)
    return <p className="sw-txt">Toque em “Atualizar”, no topo, para carregar a série da regra.</p>;
  const last = perf.points[perf.points.length - 1];
  const diff = last.real - last.strat;
  const pctOf = (v: number) => (perf.capital > 0 ? ` (${signed((v / perf.capital) * 100, 1)}%)` : "");
  return (
    <div className="sw-res">
      <p className="sw-txt">Suas operações desde {day(perf.start)}, comparadas com seguir a regra à risca.</p>
      <div className="summary perf">
        <div><span className="muted small">Seu resultado</span><b className={pnlClass(last.real)}>{signed(last.real)} USDT{pctOf(last.real)}</b></div>
        <div><span className="muted small">Regra à risca</span><b className={pnlClass(last.strat)}>{signed(last.strat)} USDT{pctOf(last.strat)}</b></div>
        <div><span className="muted small">Diferença</span><b className={pnlClass(diff)}>{signed(diff)} USDT</b></div>
      </div>
      <PerfChart points={perf.points} />
      <p className="legend small"><i className="k-real" /> seu resultado <i className="k-strat" /> regra à risca</p>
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
    </div>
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
