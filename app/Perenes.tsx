"use client";
// Acoes perenes (so o dono): lista do filtro, motivo de cada corte, o que mudou na revisao e o teste contra CDI e Ibovespa.
// Os dados sao um arquivo gerado no computador (scripts/perenes.py), gravado em config/perenes no banco do dono. Nada e comprado
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { FileUp } from "lucide-react";
import { acharEmpresa, carregarCvm, type BaseCvm } from "@/lib/empresas";
import { db } from "@/lib/firebaseClient";
import { TOPO, ler, lerPerenes, motivo, travado, type PerenesDoc, type Serie } from "@/lib/perenes";
import Note from "./Note";
import { Button, Card, EmptyState, Section, fmt } from "./ui";

const DEMO = () => typeof location !== "undefined" && location.pathname === "/demo";
const dBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const mBR = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const pct = (v: number, d = 1) => `${fmt(v * 100, d)}%`;
const NOME: Record<Serie, string> = { perenes: "Perenes", cdi: "CDI", ibovespa: "Ibovespa" };
const ORDEM: Serie[] = ["perenes", "cdi", "ibovespa"];

export default function Perenes({ meus }: { meus: string[] }) {
  const [d, setD] = useState<PerenesDoc | null | undefined>(undefined);
  const [cvm, setCvm] = useState<BaseCvm | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const [fora, setFora] = useState(false);
  useEffect(() => {
    if (DEMO()) { setD((window as { demoPerenes?: PerenesDoc }).demoPerenes ?? null); return; }
    return onSnapshot(doc(db(), "config/perenes"), (s) => setD(s.exists() ? lerPerenes(String(s.data().json ?? "")) : null), () => setD(null));
  }, []);
  useEffect(() => { let vivo = true; void carregarCvm().then((b) => { if (vivo) setCvm(b); }); return () => { vivo = false; }; }, []);
  async function escolher(f: File | undefined) {
    if (!f) return;
    setMsg(null);
    const novo = f.size < 900_000 ? lerPerenes(await f.text()) : null; // limite de 1 MB por documento no banco
    if (!novo) { setMsg("Este arquivo não é a lista do filtro. Escolha o perenes.json."); return; }
    if (d && novo.precos < d.precos) { setMsg(`Este arquivo é mais antigo (${dBR(novo.precos)}) que a lista atual (${dBR(d.precos)}).`); return; }
    if (DEMO()) { setD(novo); return; }
    try { await setDoc(doc(db(), "config/perenes"), { json: JSON.stringify(novo), at: Date.now() }); setMsg(`Lista atualizada com os preços de ${dBR(novo.precos)}.`); } catch { setMsg("Não consegui gravar. Tente de novo."); }
  }
  const botao = <label className="ui-btn secondary sm pn-arq"><FileUp size={15} aria-hidden="true" />Importar lista<input type="file" accept=".json,application/json" onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ""; }} /></label>;
  if (d === undefined) return null;
  if (!d) return (
    <Section title="Ações perenes" id="perenes" action={botao}>
      {msg && <p className="fi-info" role="status">{msg}</p>}
      <Card><EmptyState title="Só você vê esta parte" text="Importe o arquivo perenes.json para ver a lista do filtro, o motivo de cada corte e a comparação com o CDI." /></Card>
    </Section>
  );
  const r = ler(d, meus);
  const nome = (t: string) => acharEmpresa(cvm, t)?.n ?? "";
  const R = d.teste.resumo, perdeu = R.perenes.seis < R.cdi.seis;
  const presas = r.passam.slice(0, TOPO).filter(travado).map((x) => x.t);
  return (
    <Section title="Ações perenes" id="perenes" action={botao}>
      {msg && <p className="fi-info" role="status">{msg}</p>}
      <p className="dv-obs">Só você vê esta parte. Das {d.lista.length} empresas mais negociadas, {r.passam.length} passam no filtro. Preços até {dBR(d.precos)}, balanços até {dBR(d.trimestre)}.</p>
      {r.dias > 100 && <p className="fi-info">A lista tem {r.dias} dias e já pode haver balanço novo. Gere o arquivo de novo antes de usar.</p>}

      <div className="dv-cols">
        <Card>
          <div className="dv-h"><h3>Contra o CDI</h3><span>{mBR(d.teste.de)} a {mBR(d.teste.ate)}</span></div>
          <div className="pn-tab" role="table" aria-label="Teste da regra contra CDI e Ibovespa">
            <div role="row"><span role="columnheader">Por ano</span>{ORDEM.map((s) => <span key={s} role="columnheader">{NOME[s]}</span>)}</div>
            {([["Período todo", "aa"], [`Desde ${mBR(d.teste.seisDe)}`, "seis"], ["Pior mês", "mes"], ["Maior queda", "queda"]] as const).map(([l, k]) => (
              <div key={k} role="row"><span role="rowheader">{l}</span>{ORDEM.map((s) => <b key={s} role="cell">{s === "cdi" && (k === "mes" || k === "queda") ? "sem queda" : pct(R[s][k])}</b>)}</div>
            ))}
          </div>
          <p className={perdeu ? "prov-odd small pn-av" : "dv-obs"}>{perdeu && <b>Desde {mBR(d.teste.seisDe)}, a regra rendeu menos que o CDI. </b>}Ganhou do CDI em {r.cdi} de {r.anos} anos e do Ibovespa em {r.ibov}.</p>
          <Curva d={d} />
        </Card>
        <Card>
          <div className="dv-h"><h3>Desde a última revisão</h3><span>{dBR(d.revisao.data)}</span></div>
          <div className="b3-lista">
            <div><span>Entraram nas {TOPO} primeiras</span><b className="dv-set">{r.entraram.join(", ") || "nenhuma"}</b></div>
            {r.sairam.length ? r.sairam.map((x) => <div key={x.t}><span>Saiu {x.t}</span><b className="dv-set">{x.por}</b></div>) : <div><span>Saíram</span><b>nenhuma</b></div>}
          </div>
          <p className="dv-obs">A regra só troca uma vez por ano. A próxima revisão é em dezembro de {r.proxima}; até lá, isto é só acompanhamento.</p>
        </Card>
      </div>

      {presas.length > 0 && <p className="prov-odd small pn-av"><b>Confira antes: {presas.join(", ")}.</b> A oscilação encolheu muito nos últimos 60 pregões. Isso costuma acontecer quando há oferta de compra da empresa: o preço fica preso no valor da oferta e a ação pode sair da bolsa. Veja os fatos relevantes.</p>}
      <div className="dv-lista pn-lista">
        <div className="pn-cab" aria-hidden="true"><span>Papel</span><span>Oscilação em 12 meses</span><span>Parte do lucro paga</span><span>Dívida / patrimônio</span></div>
        {(todas ? r.passam : r.passam.slice(0, TOPO)).map((x, i) => (
          <div key={x.t} className="pn-l">
            <span className="dv-n"><b>{i + 1}º {x.t}{x.meu && <i className="dv-selo pos">na sua carteira</i>}{travado(x) && <i className="dv-selo warn">preço preso?</i>}</b><small>{[nome(x.t), x.antes ? `era ${x.antes}º na revisão` : null].filter(Boolean).join(" · ")}</small></span>
            <span><small>Oscilação em 12 meses</small>{pct(x.vol)}</span><span><small>Parte do lucro paga</small>{x.pay === null ? "-" : pct(x.pay, 0)}</span><span><small>Dívida / patrimônio</small>{x.div === null ? "não se aplica" : x.div < 0 ? "sobra caixa" : fmt(x.div, 2)}</span>
          </div>
        ))}
      </div>
      {r.passam.length > TOPO && <Button variant="link" size="sm" onClick={() => setTodas(!todas)}>{todas ? `ver só as ${TOPO} primeiras` : `ver as ${r.passam.length} que passam`}</Button>}
      <Button variant="link" size="sm" aria-expanded={fora} onClick={() => setFora(!fora)}>{fora ? "esconder as cortadas" : `ver as ${r.cortadas.length} cortadas e o motivo`}</Button>
      {fora && <div className="dv-lista">{r.cortadas.map((x) => (
        <div key={x.t} className="pn-c"><b>{x.t}{x.meu && <i className="dv-selo">na sua carteira</i>}</b><span>{x.cortes.map((c) => motivo(c, x, d)).join("; ")}</span></div>
      ))}</div>}
      <Note>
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
