"use client";
// Acoes perenes (so o dono): quanto as acoes do filtro pagam de dividendos, motivo de cada corte, o que mudou na revisao e o teste.
// O agendador do GitHub gera a lista toda semana (acoes-perenes.yml) e grava em config/perenes, no banco do dono. Nada e comprado
import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { acharEmpresa, carregarCvm, type BaseCvm } from "@/lib/empresas";
import { db } from "@/lib/firebaseClient";
import { TOPO, foraDoComum, ler, lerPerenes, motivo, renda, ritmo, travado, type PerenesDoc, type Serie } from "@/lib/perenes";
import Note from "./Note";
import { Button, Card, EmptyState, Fold, Section, brl, fmt } from "./ui";

const DEMO = () => typeof location !== "undefined" && location.pathname === "/demo";
const dBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const mBR = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const pct = (v: number, d = 1) => `${fmt(v * 100, d)}%`;
const NOME: Record<Serie, string> = { perenes: "Perenes", cdi: "CDI", ibovespa: "Ibovespa" };
const ORDEM: Serie[] = ["perenes", "cdi", "ibovespa"];

export default function Perenes({ meus }: { meus: string[] }) {
  const [d, setD] = useState<PerenesDoc | null | undefined>(undefined);
  const [cvm, setCvm] = useState<BaseCvm | null>(null);
  const [por, setPor] = useState<"vol" | "div">("vol");
  const [n, setN] = useState(3); // linhas a vista: 3, as 10 da regra ou todas
  const [ab, setAb] = useState<string | null>(null); // linha com os detalhes abertos (celular)
  useEffect(() => {
    if (DEMO()) { setD((window as { demoPerenes?: PerenesDoc }).demoPerenes ?? null); return; }
    return onSnapshot(doc(db(), "config/perenes"), (s) => setD(s.exists() ? lerPerenes(String(s.data().json ?? "")) : null), () => setD(null));
  }, []);
  useEffect(() => { let vivo = true; void carregarCvm().then((b) => { if (vivo) setCvm(b); }); return () => { vivo = false; }; }, []);
  if (d === undefined) return null;
  if (!d) return (
    <Section title="Ações perenes" id="perenes">
      <Card><EmptyState title="Só você vê esta parte" text="A lista é montada sozinha toda semana. A primeira ainda não chegou." /></Card>
    </Section>
  );
  const r = ler(d, meus);
  const nome = (t: string) => acharEmpresa(cvm, t)?.n ?? "";
  const R = d.teste.resumo, perdeu = R.perenes.seis < R.cdi.seis;
  const topo = r.passam.slice(0, TOPO), g = renda(topo, 10_000), P = d.teste.prov, mp = Math.max(...P.map((x) => x.v)), media = P.reduce((s, x) => s + x.v, 0) / P.length;
  const lista = por === "vol" ? r.passam : [...r.passam].sort((a, b) => ritmo(b) - ritmo(a));
  const presas = topo.filter(travado).map((x) => x.t);
  return (
    <Section title="Ações perenes" id="perenes">
      <p className="dv-obs">Só você vê esta parte. Das {d.lista.length} empresas mais negociadas, {r.passam.length} passam no filtro. Preços até {dBR(d.precos)}, balanços até {dBR(d.trimestre)}. Atualiza sozinha toda semana.</p>
      {r.dias > 20 && <p className="fi-info">A lista está parada há {r.dias} dias: a atualização automática falhou. Confira antes de usar estes números.</p>}

      <div className="dv-hero">
        <span>As {topo.length} primeiras pagaram em 12 meses</span>
        <b>{pct(g.ano)}</b>
        <p>R$ 10 mil divididos por igual entre elas, ao preço de hoje, dariam {brl(g.valorAno)} nesse ritmo, ou {brl(g.valorAno / 12)} por mês em média, antes do imposto.</p>
        <p>Pelo ritmo normal, sem anos fora do comum: {pct(g.normal)}, ou {brl(g.valorNormal)} por ano.</p>
      </div>

      {presas.length > 0 && <p className="prov-odd small pn-av"><b>Confira antes: {presas.join(", ")}.</b> A oscilação encolheu muito nos últimos 60 pregões. Isso costuma acontecer quando há oferta de compra da empresa: o preço fica preso no valor da oferta e a ação pode sair da bolsa. Veja os fatos relevantes.</p>}
      <div className="dv-abas" role="group" aria-label="Ordem da lista">
        {([["vol", "Menos oscila"], ["div", "Mais paga"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={por === k} onClick={() => setPor(k)}>{l}</button>)}
      </div>
      {por === "div" && <p className="dv-obs">Só as que passam no filtro, do maior para o menor ritmo normal de pagamento. Esta ordem não é a da regra testada: pagar muito costuma vir com mais oscilação.</p>}
      <div className="dv-lista pn-lista">
        <div className="pn-cab" aria-hidden="true"><span>Papel</span><span>Pagou em 12 meses</span><span>Ritmo normal</span><span>Parte do lucro paga</span><span>Oscilação em 12 meses</span></div>
        {lista.slice(0, n).map((x, i) => (
          <button key={x.t} type="button" className={ab === x.t ? "pn-l on" : "pn-l"} aria-expanded={ab === x.t} onClick={() => setAb(ab === x.t ? null : x.t)}>
            <span className="dv-n"><b>{i + 1}º {x.t}{x.meu && <i className="dv-selo pos">na sua carteira</i>}{travado(x) && <i className="dv-selo warn">preço preso?</i>}{foraDoComum(x) && <i className="dv-selo warn">ano fora do comum</i>}</b><small>{[nome(x.t), x.antes ? `era ${x.antes}º na revisão` : null].filter(Boolean).join(" · ")}</small></span>
            <span className="pn-pg"><small>Pagou em 12 meses</small><b>{pct(x.dys[0])}</b><em>em 12 meses</em><em>{brl(x.dpa)} por ação</em></span><span><small>Ritmo normal</small>{pct(ritmo(x))}</span><span><small>Parte do lucro paga</small>{x.pay === null ? "-" : pct(x.pay, 0)}</span><span><small>Oscilação em 12 meses</small>{pct(x.vol)}</span>
          </button>
        ))}
      </div>
      <Button variant="link" size="sm" onClick={() => setN(n === 3 ? TOPO : n === TOPO && lista.length > TOPO ? lista.length : 3)}>{n === 3 ? `ver as ${TOPO}` : n === TOPO && lista.length > TOPO ? `ver as ${lista.length} que passam` : "ver só as 3 primeiras"}</Button>
      <Fold title="O teste contra o CDI" meta={perdeu ? `rendeu menos desde ${mBR(d.teste.seisDe)}` : `${pct(R.perenes.aa)} x ${pct(R.cdi.aa)} por ano`}>
        <Card>
          <div className="pn-tab" role="table" aria-label="Teste da regra contra CDI e Ibovespa">
            <div role="row"><span role="columnheader">Por ano</span>{ORDEM.map((s) => <span key={s} role="columnheader">{NOME[s]}</span>)}</div>
            {([["Período todo", "aa"], [`Desde ${mBR(d.teste.seisDe)}`, "seis"], ["Pior mês", "mes"], ["Maior queda", "queda"]] as const).map(([l, k]) => (
              <div key={k} role="row"><span role="rowheader">{l}</span>{ORDEM.map((s) => <b key={s} role="cell">{s === "cdi" && (k === "mes" || k === "queda") ? "sem queda" : pct(R[s][k])}</b>)}</div>
            ))}
          </div>
          <p className={perdeu ? "prov-odd small pn-av" : "dv-obs"}>{perdeu && <b>Desde {mBR(d.teste.seisDe)}, a regra rendeu menos que o CDI. </b>}Ganhou do CDI em {r.cdi} de {r.anos} anos e do Ibovespa em {r.ibov}.</p>
          <p className="dv-obs">De {mBR(d.teste.de)} a {mBR(d.teste.ate)}. Aqui entram o preço e os dividendos, reinvestidos.</p>
          <Curva d={d} />
        </Card>
      </Fold>
      <Fold title="Dividendos ano a ano" meta={`média ${pct(media)}`}>
        <Card>
          <div className="pn-bars" style={{ "--cols": P.length } as React.CSSProperties} role="img" aria-label={P.map((x) => `${x.a}: ${pct(x.v)}`).join(", ")}>
            {P.map((x) => <div key={x.a}><small>{fmt(x.v * 100, P.length > 6 ? 0 : 1)}</small><i style={{ height: `${Math.max(3, (x.v / mp) * 90)}px` }} />{P.length > 6 ? `'${String(x.a).slice(2)}` : x.a}</div>)}
          </div>
          <p className="dv-obs">Quanto as {TOPO} de cada ano pagaram até a revisão seguinte, em % do preço do dia da escolha. Foi de {pct(Math.min(...P.map((x) => x.v)))} a {pct(mp)}. Fora da média, as que saíram da bolsa e ficaram sem registro de proventos.</p>
        </Card>
      </Fold>
      <Fold title="Mudanças desde a revisão" meta={r.entraram.length + r.sairam.length ? `${r.entraram.length} entrou, ${r.sairam.length} saiu` : "nenhuma"}>
        <Card>
          <div className="b3-lista">
            <div><span>Entraram nas {TOPO} primeiras</span><b className="dv-set">{r.entraram.join(", ") || "nenhuma"}</b></div>
            {r.sairam.length ? r.sairam.map((x) => <div key={x.t}><span>Saiu {x.t}</span><b className="dv-set">{x.por}</b></div>) : <div><span>Saíram</span><b>nenhuma</b></div>}
          </div>
          <p className="dv-obs">A regra só troca uma vez por ano. A próxima revisão é em dezembro de {r.proxima}; até lá, isto é só acompanhamento.</p>
        </Card>
      </Fold>
      <Fold title="Cortadas e por quê" meta={`${r.cortadas.length} empresas`}>
        <div className="dv-lista">{r.cortadas.map((x) => (
          <div key={x.t} className="pn-c"><b>{x.t}{x.meu && <i className="dv-selo">na sua carteira</i>}</b><span>{x.cortes.map((c) => motivo(c, x, d)).join("; ")}</span></div>
        ))}</div>
      </Fold>
      <Note>
        Pagou em 12 meses: dividendos e JCP brutos pela data ex, sobre o preço de {dBR(d.precos)}. Ritmo normal: o ano do meio dos 3 últimos, também sobre o preço de hoje. JCP tem imposto retido na fonte.
        Regra fixa: ações com pelo menos R$ {d.liqMin} milhões negociados por dia; saem as que deixaram de pagar em algum dos últimos 4 anos, as que tiveram prejuízo no último trimestre,
        as 10% de lucro mais instável em 5 anos, as 10% mais endividadas e as que pagaram menos de 30% do lucro de {d.exercicio}. A ordem é da que menos oscilou para a que mais oscilou em 12 meses.
        O teste compra as {TOPO} primeiras em partes iguais, troca só em dezembro, inclui ações que saíram da bolsa e desconta 0,2% por compra ou venda, sem imposto. O CDI também está antes do imposto.
        Mudar o mês da revisão ou o número de ações muda o resultado. Passado não garante o futuro. Fontes: B3 (preços e volume), Yahoo Finance (proventos), CVM (balanços, ODbL) e Banco Central (CDI).
        É o resultado de um filtro, não recomendação de compra, e o site não compra nada.
      </Note>
    </Section>
  );
}

function Curva({ d }: { d: PerenesDoc }) {
  const M = d.teste.meses, W = 640, H = 200;
  const [h, setH] = useState<number | null>(null);
  const i = h ?? M.length - 1, lg = Math.log;
  const v = M.flatMap((m) => ORDEM.map((s) => lg(m[s]))), lo = Math.min(...v), hi = Math.max(...v);
  const x = (k: number) => (k / (M.length - 1)) * W, y = (k: number) => H - 10 - ((lg(k) - lo) / (hi - lo || 1)) * (H - 20);
  const anda = (e: React.PointerEvent<SVGSVGElement>) => { const b = e.currentTarget.getBoundingClientRect(); setH(Math.max(0, Math.min(M.length - 1, Math.round(((e.clientX - b.left) / b.width) * (M.length - 1))))); };
  const real = (k: number) => `R$\u00a0${fmt(k * 1000, 0)}`;
  return (
    <div className="pn-curva">
      <p className="dv-obs">Quanto R$ 1.000 viraram até {mBR(M[i].m)}</p>
      <div className="cr-leg">{ORDEM.map((s) => <span key={s}><i className={`pn-${s}`} />{NOME[s]} {real(M[i][s])}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`R$ 1.000 viraram ${ORDEM.map((s) => `${real(M[M.length - 1][s])} em ${NOME[s]}`).join(", ")}`} onPointerMove={anda} onPointerDown={anda} onPointerLeave={() => setH(null)}>
        {[...ORDEM].reverse().map((s) => <path key={s} className={`pn-${s}`} d={M.map((m, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(m[s]).toFixed(1)}`).join("")} />)}
        {h !== null && <line x1={x(h)} x2={x(h)} y1={0} y2={H} className="cross" />}
      </svg>
    </div>
  );
}
