"use client";
// Curva da carteira do robo (estrategia x comprar e segurar), com os pesos da configuracao. Calculada sobre os candles do job
import { useState } from "react";
import { curvaCarteira } from "@/lib/carteiraRobo";
import type { AppConfig, LatestDoc } from "@/lib/types";

const pct = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
const dia = (t: number) => new Date(t).toLocaleDateString("pt-BR", { month: "2-digit", year: "numeric", timeZone: "UTC" });

export default function CarteiraRobo({ latest, cfg, teste }: { latest: LatestDoc[]; cfg: AppConfig; teste?: boolean }) {
  const c = curvaCarteira(latest.map((l) => ({ symbol: l.symbol, curva: l.curva })), cfg.weights);
  const [hov, setHov] = useState<number | null>(null);
  if (!c) return null;
  const W = 640, H = 220;
  const lg = (v: number) => Math.log(v);
  const v = teste && c.v && c.venda ? c.v : null;
  const vals = [...c.s, ...c.h, ...(v ?? [])].map(lg);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const x = (i: number) => (i / (c.t.length - 1)) * W;
  const y = (v: number) => H - 14 - ((lg(v) - lo) / (hi - lo || 1)) * (H - 28);
  const linha = (v: number[]) => v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join("");
  const marcas = [0.25, 0.5, 1, 2, 4, 8, 16].filter((m) => lg(m) >= lo && lg(m) <= hi);
  const i = hov ?? c.t.length - 1;
  const pesos = c.moedas.map((s) => `${s.replace("USDT", "")} ${Math.round((cfg.weights[s] ?? 0) * 100)}%`).join(" · ");
  return (
    <section className="card carteira-robo">
      <div className="card-head"><h2>Carteira do robô</h2><span className="muted small">{pesos} · desde {dia(c.t[0])}</span></div>
      <div className="cr-kpis">
        <div><span>Estratégia</span><b>{pct(c.estr.total)}</b><small>{pct(c.estr.cagr)} ao ano · queda máx. {pct(c.estr.mdd)}</small></div>
        <div><span>Comprar e segurar</span><b>{pct(c.seg.total)}</b><small>{pct(c.seg.cagr)} ao ano · queda máx. {pct(c.seg.mdd)}</small></div>
        {v && <div className="cr-teste"><span>Com a venda nas quedas (teste)</span><b>{pct(c.venda!.total)}</b><small>{pct(c.venda!.cagr)} ao ano · queda máx. {pct(c.venda!.mdd)} · sem recorde {c.venda!.semRecorde} dias</small></div>}
        <div><span>Maior tempo sem recorde</span><b>{c.estr.semRecorde} dias</b><small>segurando: {c.seg.semRecorde} dias</small></div>
      </div>
      <div className="cr-leg"><span><i className="cr-s" />Estratégia {pct(c.s[i] - 1)}</span><span><i className="cr-h" />Comprar e segurar {pct(c.h[i] - 1)}</span>{v && <span><i className="cr-v" />Com venda (teste) {pct(v[i] - 1)}</span>}<span className="muted">{dia(c.t[i])}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart cr-chart" role="img" aria-label={`Curva da carteira: estratégia ${pct(c.estr.total)}, comprar e segurar ${pct(c.seg.total)} desde ${dia(c.t[0])}`}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHov(Math.max(0, Math.min(c.t.length - 1, Math.round(((e.clientX - r.left) / r.width) * (c.t.length - 1))))); }}
        onMouseLeave={() => setHov(null)}>
        {marcas.map((m) => <g key={m}><line x1={0} x2={W} y1={y(m)} y2={y(m)} className="grid" /><text x={4} y={y(m) - 3} className="axis">{m === 1 ? "início" : pct(m - 1)}</text></g>)}
        <path d={linha(c.h)} className="cr-h" />
        {v && <path d={linha(v)} className="cr-v" />}
        <path d={linha(c.s)} className="cr-s" />
        {hov !== null && <line x1={x(hov)} x2={x(hov)} y1={0} y2={H} className="cross" />}
      </svg>
      <p className="muted small">Simulação com a regra de cada moeda sobre os candles diários que o robô usa: exposição do dia anterior, taxa de 0,1% por troca,
        sem funding dos perpétuos (operando em perpétuo, o resultado real fica abaixo). Escala proporcional.{v ? " A linha de teste soma a venda nas quedas (só você vê; ninguém é avisado)." : ""} Passado não garante o futuro.</p>
    </section>
  );
}
