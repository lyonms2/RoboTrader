"use client";
// Patrimonio > Crescimento: de onde veio o aumento, se ganhou da inflacao e do CDI, onde chega e (so o dono) os robos na mesma regua
import { deleteField, doc, setDoc } from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";
import { CENARIOS, MIN_DIAS, MIN_PCT, cdiPeriodo, futuro, ipcaPeriodo, diasEntre, origem, roboCdi, type LinhaRobo, type Mov, type Origem } from "@/lib/crescimento";
import { placarDt, REGRA_DT, type DayTradeDoc } from "@/lib/daytrade";
import { dayBR } from "@/lib/financeMath";
import { db } from "@/lib/firebaseClient";
import type { GastosSetup, MonthDoc } from "@/lib/gastos";
import { P } from "@/lib/paths";
import { separaPicos } from "@/lib/picos";
import { retrato } from "@/lib/walletMath";
import type { NetWorthDoc } from "@/lib/patrimonio";
import { performance } from "@/lib/performance";
import { base } from "@/lib/plano";
import { placar4h, REGRA_4H, type QuatroDoc } from "@/lib/quatro";
import type { AppConfig, FinanceDoc, LatestDoc, TradeDoc, WalletDoc, WalletHistoryDoc } from "@/lib/types";
import { tell } from "./Dialog";
import { guardWrite } from "./GastosCard";
import Note from "./Note";
import { Button, Card, EmptyState, Section, Segmented } from "./ui";

export type RobosCresc = { cfg: AppConfig; latest: LatestDoc[]; trades: TradeDoc[]; prices: Record<string, number>; daytrade: DayTradeDoc | null; quatro: QuatroDoc | null };

const fmt = (v: number, d = 0) => (Math.abs(v) < 0.5 / 10 ** d ? 0 : v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const brl = (v: number) => `${v < -0.5 ? "−" : ""}R$\u00a0${fmt(Math.abs(v))}`;
const sinal = (v: number) => `${v > 0.5 ? "+" : ""}${brl(v)}`;
const curto = (v: number) => (Math.abs(v) >= 1e6 ? `${v < 0 ? "−" : ""}R$\u00a0${fmt(Math.abs(v) / 1e6, 2)} mi` : Math.abs(v) >= 1e4 ? `${v < 0 ? "−" : ""}R$\u00a0${fmt(Math.abs(v) / 1e3)} mil` : brl(v));
const pct = (v: number, s = false) => { const x = Math.round(v * 1000) / 10; return `${x < 0 ? "−" : s && x > 0 ? "+" : ""}${fmt(Math.abs(x), 1)}%`; };
const pts = (v: number) => fmt(Math.abs(Math.round(v * 1000) / 10), 1);
const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
const cor = (v: number) => (v > 0 ? "cg-pos" : v < 0 ? "cg-neg" : "");

export default function Crescimento({ hist, live, months, setup, fin, cfg, wallet, carteira, robos }: {
  hist: NetWorthDoc[]; live: NetWorthDoc; months: Record<string, MonthDoc>; setup: GastosSetup; fin: FinanceDoc | null; cfg: AppConfig;
  wallet: WalletDoc | null; carteira: WalletHistoryDoc[]; robos?: RobosCresc; // carteira = retratos diarios (vazio quando a cripto esta escondida)
}) {
  const start = cfg.nwStart ?? null;
  const o = useMemo(() => {
    const agora = carteira.length && wallet ? [retrato(wallet)] : [];
    return origem(hist, live, months, start, 365, { carteira: separaPicos([...carteira, ...agora], (h) => h.total).ok, fin, itens: cfg.finance, respostas: cfg.movCarteira });
  }, [hist, live, months, start, carteira, wallet, fin, cfg.finance, cfg.movCarteira]);
  return (
    <div className="pat-part cg">
      {o && o.dias >= MIN_DIAS ? <>
        {o.salto && <Aviso salto={o.salto} />}
        <Movimentos movs={o.movs} />
        <div className="pat-2col">
          <DeOnde o={o} />
          <Vale o={o} fin={fin} />
        </div>
      </> : <Card><EmptyState title="Ainda juntando histórico" text={`O site grava uma foto do seu patrimônio por dia. Com ${MIN_DIAS} dias, aparece aqui quanto você guardou e quanto o dinheiro rendeu.`} /></Card>}
      {start && <p className="cg-desde">A conta começa em {dia(start)}. <button type="button" onClick={() => void comecar(null)}>Usar todo o histórico</button></p>}
      <Chega ini={live.net - (live.byGroup.bens ?? 0)} months={months} temMeta={!!setup.accounts?.length} />
      {robos && <Robos r={robos} fin={fin} />}
      <Note>Imóveis e veículos ficam fora, porque o valor deles é informado por você. Em cada investimento: rendeu = valor de hoje − valor no começo − o que você colocou + o que você tirou. Ações, FIIs, Tesouro e cripto usam a quantidade e o preço de cada dia; o cofrinho usa os lançamentos ligados e a conferência com o banco.
        Juros e proventos lançados em Rendimentos entram; aluguel conta como dinheiro guardado. A carteira cripto é medida em dólar, e a variação do dólar aparece separada. Um movimento muito pequeno da carteira (até US$ 5 ou 0,3% dela) conta como juro ou taxa.
        &quot;Você guardou&quot; é o resto: o que sobrou, dívida paga e cadastros novos.
        CDI, IPCA e dólar vêm do Banco Central; o IPCA do mês ainda não divulgado usa a média de 12 meses. Tudo antes do imposto. Passado não garante futuro. Não é recomendação de investimento.</Note>
    </div>
  );
}

// mesmo comeco do grafico do Inicio (nada e apagado)
async function comecar(d: string | null) {
  try { guardWrite(); await setDoc(doc(db(), P("config/main")), { nwStart: d ?? deleteField() }, { merge: true }); } catch (e) { void tell(`Não salvou: ${e instanceof Error ? e.message : String(e)}`); }
}

function Aviso({ salto }: { salto: NonNullable<Origem["salto"]> }) {
  return (
    <div className="cg-aviso" role="status">
      <p>Em {dia(salto.dia)} seu patrimônio {salto.v > 0 ? "subiu" : "caiu"} <b>{brl(Math.abs(salto.v))}</b> de uma vez. Se foi um cadastro, e não dinheiro {salto.v > 0 ? "novo" : "que saiu"}, comece a conta nesse dia.</p>
      <Button size="sm" onClick={() => void comecar(salto.dia)}>Começar em {dia(salto.dia)}</Button>
    </div>
  );
}

// Movimento da carteira que o site nao soube explicar: a pessoa responde com um toque. Os de menos de 2 dias esperam, porque leitura errada volta sozinha
async function responder(l: Mov[], r: "dinheiro" | "resultado" | null) {
  try {
    guardWrite();
    await setDoc(doc(db(), P("config/main")), { movCarteira: r ? Object.fromEntries(l.map((m) => [m.dia, { v: Math.round(m.v * 100) / 100, r }])) : deleteField() }, { merge: true });
  } catch (e) { void tell(`Não salvou: ${e instanceof Error ? e.message : String(e)}`); }
}
function Movimentos({ movs }: { movs: Mov[] }) {
  const hoje = dayBR(Date.now()), l = movs.filter((m) => !m.r && diasEntre(m.dia, hoje) >= 2), dadas = movs.filter((m) => m.fonte === "resposta").length;
  if (!l.length) return dadas ? <p className="cg-desde">Você explicou {dadas} {dadas === 1 ? "movimento" : "movimentos"} da carteira. <button type="button" onClick={() => void responder([], null)}>Responder de novo</button></p> : null;
  return (
    <div className="cg-aviso cg-mov" role="status">
      <p><b>{l.length === 1 ? "Um movimento da carteira" : `${l.length} movimentos da carteira`} para confirmar.</b> O site viu o valor mudar, mas não sabe o motivo.</p>
      {l.slice(0, 4).map((m) => <div key={m.dia}><span>{dia(m.dia)}: {m.v > 0 ? "entraram" : "saíram"} <b>US$&nbsp;{fmt(Math.abs(m.v))}</b></span>
        <span><Button size="sm" onClick={() => void responder([m], "dinheiro")}>{m.v > 0 ? "Coloquei dinheiro" : "Tirei dinheiro"}</Button><Button size="sm" onClick={() => void responder([m], "resultado")}>{m.v > 0 ? "Foi ganho" : "Foi perda"}</Button></span></div>)}
      {l.length > 4 && <p>Mais {l.length - 4} depois destes.</p>}
      {l.length > 1 && <button type="button" onClick={() => void responder(l, "dinheiro")}>Todos foram dinheiro que coloquei ou tirei</button>}
    </div>
  );
}

const periodo = (o: Origem) => (o.dias >= 360 ? "últimos 12 meses" : `desde ${dia(o.de)}`);

function DeOnde({ o }: { o: Origem }) {
  const tot = o.fim - o.ini, conf = Math.abs(o.confirmar) > 0.5;
  const partes = [
    { id: "g", v: o.guardou, nome: o.guardou < 0 ? "Você usou" : "Você guardou" },
    { id: "r", v: o.rendeu, nome: o.rendeu < 0 ? "Os investimentos caíram" : "O dinheiro rendeu" },
    ...(o.carteira ? [{ id: "d", v: o.cambio, nome: o.cambio < 0 ? "O dólar caiu" : "O dólar subiu" }] : []),
    ...(conf ? [{ id: "c", v: o.confirmar, nome: "A confirmar" }] : []),
  ];
  const soma = partes.reduce((s, p) => s + Math.abs(p.v), 0), positivo = partes.every((p) => p.v >= 0);
  const k = (p: { id: string; v: number }) => (p.v < 0 && p.id !== "c" ? "menos" : p.id);
  return (
    <Section title="De onde veio a mudança" action={<span>{periodo(o)}</span>}><Card>
      <p className={`cg-num ${cor(Math.round(tot))}`}>{sinal(tot)}</p>
      <p className="cg-sub">de {brl(o.ini)} para {brl(o.fim)}, sem imóveis e veículos</p>
      {soma > 0.5 && <div className="cg-barra" aria-hidden="true">{partes.map((p) => <i key={p.id} className={k(p)} style={{ flexGrow: Math.abs(p.v) / soma }} />)}</div>}
      {partes.map((p) => <div key={p.id} className="cg-lin"><span><i className={`cg-k ${k(p)}`} />{p.nome}</span><b>{sinal(p.v)}{positivo && soma > 0.5 ? ` · ${fmt((p.v / soma) * 100)}%` : ""}</b></div>)}
      {o.carteira && <p className="cg-obs">A carteira cripto é medida em dólar. &quot;{partes[2].nome}&quot; é só o efeito do câmbio sobre ela.</p>}
      {o.estimadoAte && <p className="cg-obs">{diasEntre(o.estimadoAte, o.ate) > 0 ? `Até ${dia(o.estimadoAte)}` : "Por enquanto,"} a conta é aproximada, porque o site ainda não guardava a quantidade de cada investimento. Os próximos dias já entram com a conta exata.</p>}
    </Card></Section>
  );
}

function Vale({ o, fin }: { o: Origem; fin: FinanceDoc | null }) {
  const ipca = ipcaPeriodo(fin, o.de, o.ate), cdi = cdiPeriodo(fin, o.de, o.ate);
  const falta = o.dias < MIN_PCT ? `Com ${MIN_PCT} dias de histórico dá para comparar. Faltam ${MIN_PCT - o.dias}.`
    : Math.abs(o.confirmar) > 0.5 ? "Falta confirmar um movimento da carteira cripto. Se ele acabou de aparecer, o site espera 2 dias, porque leitura errada volta sozinha."
    : o.ret === null ? "Cadastre um investimento para comparar com a inflação e o CDI." : ipca === null || cdi === null ? "Faltam os índices do Banco Central. Toque em “Atualizar cotações”, em Investimentos." : null;
  if (falta) return <Section title="Está valendo a pena?"><Card><EmptyState title="Ainda não dá para comparar" text={falta} /></Card></Section>;
  const ret = o.ret!, real = (1 + ret) / (1 + ipca!) - 1, dif = Math.round((ret - cdi!) * 1000) / 1000;
  const max = Math.max(ret, ipca!, cdi!, 0.001) * 1.03;
  const reg: [string, number, string][] = [["Inflação (IPCA)", ipca!, "i"], ["Seus investimentos", ret, "c"], ["CDI", cdi!, "d"]];
  return (
    <Section title="Está valendo a pena?" action={<span>{periodo(o)}</span>}><Card>
      <p className={`cg-num ${cor(Math.round(real * 1000))}`}>{pct(real, true)}</p>
      <p className="cg-sub">{real >= 0 ? "acima da inflação: o dinheiro investido compra mais que antes" : "abaixo da inflação: o dinheiro investido compra menos que antes"}</p>
      {reg.map(([n, v, k]) => <div key={n} className="cg-reg"><div><span>{n}</span><b>{pct(v)}</b></div><div className="cg-tri"><i className={k} style={{ width: `${Math.max(0, (v / max) * 100)}%` }} /></div></div>)}
      <p className="cg-obs">{dif === 0 ? <b>Empatou com o CDI.</b> : <b className={cor(dif)}>Ficou {pts(dif)} {Math.abs(dif) < 0.0195 ? "ponto" : "pontos"} {dif > 0 ? "acima" : "abaixo"} do CDI.</b>} Antes do imposto.</p>
      {o.carteira && o.retSemDolar !== null && <p className="cg-obs">Sem a variação do dólar, seus investimentos {Math.round(o.retSemDolar * 1000) < 0 ? <>teriam caído <b>{pct(Math.abs(o.retSemDolar))}</b></> : <>teriam rendido <b>{pct(o.retSemDolar)}</b></>} no período.</p>}
    </Card></Section>
  );
}

const PRAZOS = [{ id: "5", label: "5 anos" }, { id: "10", label: "10 anos" }, { id: "20", label: "20 anos" }] as const;
function Chega({ ini, months, temMeta }: { ini: number; months: Record<string, MonthDoc>; temMeta: boolean }) {
  const b = base(months);
  const media = b.ok && b.sobra > 0 ? Math.round(b.sobra / 50) * 50 : null;
  const [mes, setMes] = useState<number | null>(null);
  const [prazo, setPrazo] = useState<"5" | "10" | "20">("10");
  const v = mes ?? media ?? 500, anos = Number(prazo), n = anos * 12;
  const max = Math.max(5000, Math.ceil((media ?? 0) / 1000) * 2000);
  const mais = futuro(ini, v + 300, 0.04, n) - futuro(ini, v, 0.04, n), ponto = futuro(ini, v, 0.05, n) - futuro(ini, v, 0.04, n);
  return (
    <Section title="Onde você chega"><Card>
      <Segmented label="Prazo" options={[...PRAZOS]} value={prazo} onChange={setPrazo} />
      <div className="cg-ctrl"><label htmlFor="cg-mes">Guardando por mês</label>
        <input id="cg-mes" type="range" min={0} max={max} step={50} value={v} onChange={(e) => setMes(Number(e.target.value))} aria-valuetext={brl(v)} /><b>{brl(v)}</b></div>
      <p className="cg-sub">{media !== null ? <>Sua média: {brl(media)} por mês ({b.n} {b.n === 1 ? "mês fechado" : "meses fechados"}).{mes !== null && mes !== media && <> <button type="button" onClick={() => setMes(null)}>Voltar para ela</button></>}</>
        : b.ok ? "Nos últimos meses não sobrou dinheiro. Arraste para ver o que muda se sobrar." : temMeta ? "Com 2 meses fechados, começa na sua média. Por enquanto, é um exemplo." : "Valor de exemplo: arraste para o seu."}</p>
      <div className="cg-cen">{CENARIOS.map((c) => <div key={c.id} className={c.id === "medio" ? "on" : ""}><span>{c.nome} · {fmt(c.t * 100)}%</span><b>{curto(futuro(ini, v, c.t, n))}</b></div>)}</div>
      <Grafico ini={ini} mes={v} anos={anos} />
      <p className="cg-obs">Faixa: do cenário fraco ao bom. Linha laranja: médio. Tracejado: só o que você guardou, sem render.</p>
      <p className="cg-frase">Em {anos} anos, guardar <b>R$ 300 a mais</b> por mês soma <b>{curto(mais)}</b>. Render <b>1 ponto a mais</b> por ano soma <b>{curto(ponto)}</b>.</p>
      <p className="cg-obs">Começa nos {brl(ini)} de hoje. Em dinheiro de hoje: as taxas são ao ano, já sem a inflação, e o valor guardado sobe junto com ela. É uma conta, não uma promessa.</p>
    </Card></Section>
  );
}

function Grafico({ ini, mes, anos }: { ini: number; mes: number; anos: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 220, B = H - 24, n = anos * 12, ms = Array.from({ length: 61 }, (_, k) => Math.round((k * n) / 60));
  const f = (t: number) => ms.map((m) => futuro(ini, mes, t, m));
  const fraco = f(0.02), medio = f(0.04), bom = f(0.06), so = ms.map((m) => ini + mes * m);
  const lo = Math.min(0, ini), hi = Math.max(...bom, ...so, lo + 1), top = lo + (hi - lo) * 1.06;
  const x = (k: number) => (k / 60) * (W - 6), y = (v: number) => B - ((v - lo) / (top - lo)) * (B - 14);
  const pt = (l: number[]) => l.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`);
  const bruto = (top - lo) / 3, pot = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((k) => k >= bruto)!;
  const marcas: number[] = [];
  for (let v = Math.ceil(lo / passo) * passo; v < top; v += passo) marcas.push(v);
  const xs = anos === 5 ? [0, 1, 2, 3, 4, 5] : anos === 10 ? [0, 2, 4, 6, 8, 10] : [0, 5, 10, 15, 20];
  return (
    <div ref={box}><svg className="cg-graf" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`Em ${anos} anos: ${curto(fraco[60])} no cenário fraco, ${curto(medio[60])} no médio e ${curto(bom[60])} no bom`}>
      {marcas.map((v) => <g key={v}><line x1={0} x2={W} y1={y(v)} y2={y(v)} />{Math.abs(v) > 0.5 && <text x={0} y={y(v) - 5}>{curto(v)}</text>}</g>)}
      <polygon points={[...pt(bom), ...pt(fraco).reverse()].join(" ")} />
      <polyline className="so" points={pt(so).join(" ")} />
      <polyline className="med" points={pt(medio).join(" ")} />
      <circle cx={x(60)} cy={y(medio[60])} r={4} />
      {xs.map((a) => <text key={a} x={x((a / anos) * 60)} y={H - 5} textAnchor={a === 0 ? "start" : a === anos ? "end" : "middle"}>{a === 0 ? "hoje" : a === anos ? `${a} anos` : a}</text>)}
    </svg></div>
  );
}

const papel = (n: number, r: { desde: number; meta: number }) => (Date.now() < r.desde + 86_400_000 ? "papel · começando agora" : `papel · ${n} de ${r.meta} operações`);
function Robos({ r, fin }: { r: RobosCresc; fin: FinanceDoc | null }) {
  const perf = performance(r.cfg, r.latest, r.trades, r.prices);
  const dt = placarDt(r.daytrade?.ops ?? []), q = placar4h(r.quatro?.ops ?? []);
  const linhas: { nome: string; sub: string; l: LinhaRobo | null }[] = [
    { nome: "Swing", sub: perf ? `suas operações, desde ${dia(roboCdi(fin, perf.start, 0).desde)}` : "nenhuma operação registrada",
      l: perf && perf.capital > 0 ? roboCdi(fin, perf.start, perf.points[perf.points.length - 1].real / perf.capital) : null },
    { nome: "4 horas", sub: papel(q.n, REGRA_4H), l: roboCdi(fin, REGRA_4H.desde, q.total) },
    { nome: "Day trade", sub: papel(dt.n, REGRA_DT), l: roboCdi(fin, REGRA_DT.desde, dt.total) },
  ];
  const semCambio = linhas.some((x) => x.l && x.l.dias > 0 && !x.l.cambio);
  return (
    <Section title="Robôs contra o CDI" action={<span>só você vê</span>}><Card>
      <table className="cg-tab"><thead><tr><th>Robô</th><th>Rendeu</th><th>CDI</th><th>Diferença</th></tr></thead><tbody>
        {linhas.map(({ nome, sub, l }) => { const ok = l && l.dias > 0; return (
          <tr key={nome}><th scope="row">{nome}<small>{sub}</small></th><td>{ok ? pct(l.ret, true) : "—"}</td><td>{ok && l.cdi !== null ? pct(l.cdi, true) : "—"}</td>
            <td className={ok && l.dif !== null ? cor(Math.round(l.dif * 1000)) : ""}>{ok && l.dif !== null ? `${l.dif < -0.0005 ? "−" : l.dif >= 0.0005 ? "+" : ""}${pts(l.dif)} pt` : "—"}</td></tr>
        ); })}
      </tbody></table>
      <p className="cg-obs">{semCambio ? "Sem a cotação do dólar no começo do período: o resultado está em dólar e não dá para comparar. Toque em “Atualizar cotações”, em Investimentos."
        : "Em reais: o capital dos robôs fica em dólar, então a variação do dólar entra no resultado. Operação aberta no papel só conta quando fecha."} Com menos de 20 operações, ainda pode ser sorte.</p>
    </Card></Section>
  );
}
