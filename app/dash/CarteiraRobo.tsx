"use client";
// Curva da carteira do robo (estrategia x comprar e segurar), com os pesos da configuracao. Calculada sobre os candles do job
import { useState } from "react";
import { curvaCarteira } from "@/lib/carteiraRobo";
import type { AppConfig, LatestDoc } from "@/lib/types";
import Note from "../Note";

const pct = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
const dia = (t: number) => new Date(t).toLocaleDateString("pt-BR", { month: "2-digit", year: "numeric", timeZone: "UTC" });

export default function CarteiraRobo({ latest, cfg, teste }: { latest: LatestDoc[]; cfg: AppConfig; teste?: boolean }) {
  const c = curvaCarteira(latest.map((l) => ({ symbol: l.symbol, curva: l.curva })), cfg.weights);
  const [hov, setHov] = useState<number | null>(null);
  const [comTeste, setComTeste] = useState(false);
  if (!c) return null;
  const W = 640, H = 220;
  const lg = (v: number) => Math.log(v);
  const temTeste = !!teste && !!c.v && !!c.venda, v = temTeste && comTeste ? c.v! : null;
  const vals = [...c.s, ...c.h, ...(v ?? [])].map(lg);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const x = (i: number) => (i / (c.t.length - 1)) * W;
  const y = (v: number) => H - 14 - ((lg(v) - lo) / (hi - lo || 1)) * (H - 28);
  const linha = (v: number[]) => v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join("");
  const marcas = [0.25, 0.5, 1, 2, 4, 8, 16].filter((m) => lg(m) >= lo && lg(m) <= hi);
  const i = hov ?? c.t.length - 1;
  const pesos = c.moedas.map((s) => `${s.replace("USDT", "")} ${Math.round((cfg.weights[s] ?? 0) * 100)}%`).join(" · ");
  return (
    <div className="carteira-robo sw-res">
      <p className="sw-txt">Se a regra fosse seguida à risca desde {dia(c.t[0])}, com {pesos}.</p>
      <div className="cr-kpis">
        <div><span>Regra do robô</span><b>{pct(c.estr.total)}</b><small>{pct(c.estr.cagr)} ao ano · queda máx. {pct(c.estr.mdd)}</small></div>
        <div><span>Comprar e segurar</span><b>{pct(c.seg.total)}</b><small>{pct(c.seg.cagr)} ao ano · queda máx. {pct(c.seg.mdd)}</small></div>
        {v && <div className="cr-teste"><span>Com o teste de venda</span><b>{pct(c.venda!.total)}</b><small>{pct(c.venda!.cagr)} ao ano · queda máx. {pct(c.venda!.mdd)}</small></div>}
      </div>
      <div className="cr-leg"><span><i className="cr-s" />Regra {pct(c.s[i] - 1)}</span><span><i className="cr-h" />Comprar e segurar {pct(c.h[i] - 1)}</span>{v && <span><i className="cr-v" />Com o teste de venda {pct(v[i] - 1)}</span>}<span className="muted">{dia(c.t[i])}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart cr-chart" role="img" aria-label={`Curva da carteira: estratégia ${pct(c.estr.total)}, comprar e segurar ${pct(c.seg.total)} desde ${dia(c.t[0])}`}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHov(Math.max(0, Math.min(c.t.length - 1, Math.round(((e.clientX - r.left) / r.width) * (c.t.length - 1))))); }}
        onMouseLeave={() => setHov(null)}>
        {marcas.map((m) => <g key={m}><line x1={0} x2={W} y1={y(m)} y2={y(m)} className="grid" /><text x={4} y={y(m) - 3} className="axis">{m === 1 ? "início" : pct(m - 1)}</text></g>)}
        <path d={linha(c.h)} className="cr-h" />
        {v && <path d={linha(v)} className="cr-v" />}
        <path d={linha(c.s)} className="cr-s" />
        {hov !== null && <line x1={x(hov)} x2={x(hov)} y1={0} y2={H} className="cross" />}
      </svg>
      {temTeste && <label className="fichas-filtro small"><input type="checkbox" checked={comTeste} onChange={(e) => setComTeste(e.target.checked)} /> Mostrar o teste de venda nas quedas</label>}
      <Note>Simulação sobre os candles diários, com a exposição do dia anterior e 0,1% de taxa por troca, sem a taxa de financiamento dos contratos perpétuos (neles, o resultado real fica abaixo).
        A regra chegou a ficar {c.estr.semRecorde} dias sem recorde; quem só segurou, {c.seg.semRecorde}. Escala proporcional. Passado não garante o futuro.</Note>
    </div>
  );
}
