"use client";
// Robo swing: o que fazer no topo, as moedas em linhas (uma aberta por vez), um bloco de resultado e o resto recolhido
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { fechouEm, health, referenceOf, sinalVencido } from "@/lib/robotStats";
import { decide, PARAMS_MOEDA, paramsDe, type Decision } from "@/lib/strategy";
import { SYMBOLS, type AppConfig, type LatestDoc, type TradeDoc } from "@/lib/types";
import { REGRA_VENDA, TESTE_VENDA_DESDE } from "@/lib/venda";
import Chart from "../Chart";
import Note from "../Note";
import { Badge, Card, EmptyState, Fold, Section, Segmented } from "../ui";
import { type Prices } from "../usePrices";
import CarteiraRobo from "./CarteiraRobo";
import { moeda } from "./DayTrade";
import { Performance } from "./Robo";
import { currentPrice, day, fmt, fmtPx, fmtQty, openPnl, pnlClass, signed } from "./util";

const DIA_MS = 86_400_000;
const EVENTO = { entrada: "Compra", reentrada: "Reentrada", cheia: "Posição cheia", meia: "Reduz a metade", saida: "Venda" } as const;
const ACAO: Partial<Record<Decision["kind"], string>> = { COMPRAR: "Comprar", REENTRADA: "Comprar meia posição de", VENDER_TUDO: "Vender tudo de", COMPRAR_MAIS: "Comprar mais", VENDER_PARTE: "Vender parte de" };
const pct = (v: number, d = 1) => `${v > 0 ? "+" : ""}${fmt(v * 100, d)}%`;
// Preco de referencia com 2 casas (ou mais para moedas baratas): so para leitura, nao e quantidade
const refPx = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: v >= 100 ? 2 : 4 });
const juntar = (l: string[]) => l.join(", ").replace(/, ([^,]*)$/, " e $1");

function useAgora(ms = 30_000) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setT(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return t;
}

// Tudo o que a tela precisa saber de uma moeda, calculado uma vez
function ler(l: LatestDoc, cfg: AppConfig, prices: Prices) {
  const p = paramsDe(l.symbol, cfg.reentry), s = l.state, cur = currentPrice(l, prices);
  const capital = cfg.capitalUsdt * (cfg.weights[l.symbol] ?? 0), pos = cfg.positions[l.symbol] ?? 0;
  const d = decide(s, capital, pos, p), pd = l.preview?.state ? decide(l.preview.state, capital, pos, p) : null;
  const dentro = s.expo > 0, sma = s.sma ?? 0, buf = p.bufferPct / 100;
  const linha = sma * (dentro ? 1 - buf : 1 + buf), dist = cur.price > 0 && linha > 0 ? linha / cur.price - 1 : null;
  // resto de uma posicao antiga (menos de 10% da fatia da moeda): continua sendo venda, mas nao e o assunto do dia
  const sobra = d.kind === "VENDER_TUDO" && pos * cur.price < 0.1 * capital;
  return { l, p, s, cur, capital, pos, d, pd, dentro, sma, buf, linha, dist, sobra, coin: moeda(l.symbol), acao: d.qty > 0 && !sobra, muda: !!pd && pd.kind !== d.kind };
}
type Lida = ReturnType<typeof ler>;

export default function Swing({ latest, cfg, trades, prices, study }: { latest: LatestDoc[]; cfg: AppConfig; trades: TradeDoc[]; prices: Prices; study?: boolean }) {
  const agora = useAgora();
  const [aberta, setAberta] = useState<string | null>(null);
  const [res, setRes] = useState<"sim" | "real">("sim");
  if (!latest.length) return <Card><EmptyState title="Nenhum sinal ainda" text="Toque em “Atualizar”, no topo, para calcular." /></Card>;
  const moedas = [...latest].sort((a, b) => SYMBOLS.indexOf(a.symbol) - SYMBOLS.indexOf(b.symbol)).map((l) => ler(l, cfg, prices));
  const falta = DIA_MS - (agora % DIA_MS), hh = Math.floor(falta / 3_600_000), mm = Math.floor((falta % 3_600_000) / 60_000);
  const acoes = study ? [] : moedas.filter((m) => m.acao), dentro = moedas.filter((m) => m.dentro), sobras = study ? [] : moedas.filter((m) => m.sobra);
  const valor = sobras.reduce((s, m) => s + m.pos * m.cur.price, 0), mudam = study ? [] : moedas.filter((m) => m.muda);
  const fechamento = new Date(fechouEm(Math.min(...latest.map((l) => l.state.t)))).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  const vencido = sinalVencido(latest.map((l) => l.state.t), agora);
  const real = !study && trades.length > 0;
  return (
    <div className="pat-part dt sw">
      <div className="dv-hero">
        <span>{study ? `Estudo educacional: fechamento de ${fechamento}, 21h` : `Sinal oficial do fechamento de ${fechamento}, 21h`}</span>
        <b>{acoes.length ? acoes.map((m) => `${ACAO[m.d.kind] ?? ""} ${m.coin}`).join(" · ") : dentro.length ? `Comprado em ${juntar(dentro.map((m) => m.coin))}` : "Fora das três moedas"}</b>
        {vencido && <p><b className="warn">Este sinal já venceu: houve outro fechamento às 21h, e o cálculo novo ainda não chegou.</b></p>}
        <p>{study || vencido ? "" : acoes.length ? "Vale até o próximo fechamento. " : sobras.length ? "" : "Nada a fazer agora. "}Próximo fechamento em {hh}h{String(mm).padStart(2, "0")}.
          {mudam.length > 0 && <> Se o dia fechasse agora, o sinal mudaria em <b>{juntar(mudam.map((m) => m.coin))}</b>.</>}
          {sobras.length > 0 && <> {sobras.length === 1 ? "Há uma sobra" : "Há sobras"} de {juntar(sobras.map((m) => m.coin))} na carteira (US$&nbsp;{fmt(valor)}), que a regra manda vender.</>}</p>
      </div>

      <Section title="Moedas" action={<span>toque para ver o gráfico</span>}><Card>
        {moedas.map((m) => <Moeda key={m.l.symbol} m={m} cfg={cfg} study={study} aberta={aberta === m.l.symbol} onAbrir={() => setAberta(aberta === m.l.symbol ? null : m.l.symbol)} />)}
      </Card></Section>

      <Section title="Resultado"><Card>
        {real && <Segmented label="Qual resultado" options={[{ id: "sim", label: "Regra (simulação)" }, { id: "real", label: "Meu resultado" }]} value={res} onChange={setRes} />}
        {real && res === "real" ? <Performance cfg={cfg} latest={latest} trades={trades} prices={prices} /> : <CarteiraRobo latest={latest} cfg={cfg} teste={!study} />}
      </Card></Section>

      {!study && moedas.some((m) => m.l.venda) && <Fold title="Teste de venda nas quedas"><Card>
        <p className="sw-txt">Não é sinal e ninguém é avisado. Mostra o que aconteceria se a regra também apostasse na queda, com meia mão.</p>
        {moedas.map((m) => { const v = m.l.venda, r = REGRA_VENDA[m.l.symbol]; return v && r ? (
          <div key={m.l.symbol} className="dt-hoje">
            <div><b>{m.coin}</b><Badge tone={v.hoje < 0 ? "info" : "neutral"}>{v.hoje < 0 ? `vendido ${fmt(-v.hoje * 100, 0)}% no teste` : "fora"}</Badge>{v.desde.dias > 0 && <span className={`dt-dir ${pnlClass(v.desde.ret)}`}>{pct(v.desde.ret)}</span>}</div>
            <small>Vende abaixo da média de {r.sma} dias − {r.folga}%, com a HMA {r.hma} caindo e a média de 200 dias em queda.</small>
          </div>) : null; })}
        <p className="sw-txt">Resultado desde {new Date(TESTE_VENDA_DESDE).toLocaleDateString("pt-BR", { timeZone: "UTC" })}.</p>
      </Card></Fold>}
      <Fold title="Como a regra funciona"><Card>
        <ol className="dt-passos">
          <li><b>Quando decide:</b> uma vez por dia, no fechamento das 21h.</li>
          <li><b>Compra:</b> se o preço fechou acima da média longa, com uma folga, e a média rápida (HMA) está subindo.{cfg.reentry ? " Também compra meia posição quando o preço cai até a média longa e volta a subir." : ""}</li>
          <li><b>Saída:</b> se fechou abaixo da média longa, com a mesma folga, ou se a HMA virou para baixo.</li>
          <li><b>Valores de cada moeda:</b> {moedas.map((m) => `${m.coin}, média de ${m.p.sma} dias ± ${fmt(m.p.bufferPct, m.p.bufferPct % 1 ? 1 : 0)}% e HMA ${m.p.hma}${PARAMS_MOEDA[m.l.symbol] ? " (ajustada em 03/12/2026)" : ""}`).join("; ")}.</li>
        </ol>
      </Card></Fold>
    </div>
  );
}

function Moeda({ m, cfg, study, aberta, onAbrir }: { m: Lida; cfg: AppConfig; study?: boolean; aberta: boolean; onAbrir: () => void }) {
  const { l, p, s, cur, dentro, linha, dist } = m;
  const h = l.stats ? health(l.stats, referenceOf(l.symbol, cfg.reentry)) : null;
  const passou = dist !== null && (dentro ? dist >= 0 : dist <= 0);
  const hma = s.hmaDown ? "caindo" : "subindo";
  return (
    <div className="dt-hoje sw-moeda" id={`robo-${l.symbol}`}>
      <button type="button" className="sw-linha" aria-expanded={aberta} onClick={onAbrir}>
        <span className="sw-topo"><b>{m.coin}</b><Badge tone={dentro ? "pos" : "neutral"}>{dentro ? `comprado ${fmt(s.expo * 100, 0)}%` : "fora"}</Badge>
          {h && h.level !== "ok" && <Badge tone={h.level === "bad" ? "neg" : "warn"}>{h.level === "bad" ? "fora do esperado" : "atenção"}</Badge>}
          <span className="dt-dir">{fmtPx(cur.price)}</span><ChevronDown size={18} aria-hidden="true" /></span>
        {!study && m.acao && <span className={`sw-acao ${m.d.kind.startsWith("VENDER") ? "neg" : "pos"}`}>{ACAO[m.d.kind]} {m.coin}: {fmtQty(m.d.qty)} (US$&nbsp;{fmt(m.d.qty * s.close)})</span>}
        {dist !== null && <small>{dentro ? "Sai se fechar abaixo de" : "Entra se fechar acima de"} <b>{refPx(linha)}</b> {passou ? "(o preço já está lá)" : `(${pct(dist)})`}{dentro ? `${s.stop !== null ? `, abaixo do stop (${refPx(s.stop)})` : ""} ou se a HMA virar para baixo` : `, com a HMA subindo`}. Hoje a HMA está {hma}.</small>}
      </button>
      {aberta && <div className="sw-corpo">
        {!study && m.muda && l.preview && <p className="sw-previa"><b>Prévia, não é sinal:</b> se o dia fechasse agora a {fmtPx(l.preview.state.close)}, mudaria para “{(ACAO[m.pd!.kind] ? `${ACAO[m.pd!.kind]} ${m.coin}` : m.pd!.kind === "MANTER" ? "manter a posição" : "ficar fora")}”.</p>}
        <Chart chart={l.chart} />
        <p className="legend small"><i className="k-close" /> preço <i className="k-sma" /> média de {p.sma} dias <i className="k-hma" /> HMA {p.hma} <i className="k-band" /> comprado <span className="mk-leg in">▲</span> entrada <span className="mk-leg out">▼</span> saída</p>
        <dl className="sw-dados">
          {!study && m.pos > 0 && <Posicao m={m} cfg={cfg} />}
          {dentro && s.stop !== null && <><dt>Stop da reentrada</dt><dd>{refPx(s.stop)} ({pct(s.stop / cur.price - 1)})</dd></>}
          {!dentro && cfg.reentry && <><dt>Meia posição, se repicar na média</dt><dd>{refPx(m.sma)} ({pct(m.sma / cur.price - 1)})</dd></>}
          <dt>Último fechamento ({day(s.t)})</dt><dd>{fmtPx(s.close)}</dd>
          <dt>Oscilação em 30 dias</dt><dd>{fmt((s.vol ?? 0) * 100, 0)}% ao ano</dd>
          {!study && <><dt>Fatia do robô</dt><dd>US$ {fmt(m.capital)}</dd></>}
        </dl>
        {h && l.stats && <Historico l={l} h={h} reentry={cfg.reentry} />}
        {!!l.events?.length && <Fold title="Sinais anteriores" count={l.events.length} countTone="neutral">
          <ul className="events">{[...l.events].reverse().map((e) => (
            <li key={e.t}>
              <div className="ev-top"><span className="muted">{day(e.t)}</span><b className={e.kind === "saida" || e.kind === "meia" ? "neg" : "pos"}>{EVENTO[e.kind]}</b><span>{fmtPx(e.price)}</span>
                {e.ret !== null && <span className={`ev-ret ${pnlClass(e.ret)}`}>{signed(e.ret * 100, 1)}%</span>}</div>
              <div className="muted small">{e.reason}</div>
            </li>))}</ul>
          <Note>A porcentagem na venda é a variação do preço desde a entrada, sem o tamanho da posição.</Note>
        </Fold>}
      </div>}
    </div>
  );
}

function Posicao({ m, cfg }: { m: Lida; cfg: AppConfig }) {
  const pnl = openPnl(cfg, m.l.symbol, m.cur.price), avg = cfg.avgPrice?.[m.l.symbol] ?? 0;
  return <>
    <dt>{m.sobra ? "Sobra na carteira, para vender" : "Sua posição"}</dt><dd>{fmtQty(m.pos)} {m.coin} (US$ {fmt(m.pos * m.cur.price)})</dd>
    <dt>Ganho ou perda nela</dt><dd className={pnlClass(pnl.usdt)}>{avg > 0 ? `US$ ${signed(pnl.usdt)} (${signed(pnl.pct, 1)}%)` : "sem preço médio"}</dd>
  </>;
}

function Historico({ l, h, reentry }: { l: LatestDoc; h: ReturnType<typeof health>; reentry: boolean }) {
  const st = l.stats!, ref = referenceOf(l.symbol, reentry);
  return (
    <Fold title="Histórico da regra" meta={h.label.toLowerCase()} defaultOpen={h.level === "bad"}>
      {h.reasons.length > 0 && <ul className="alerts small">{h.reasons.map((r) => <li key={r} className={h.level === "bad" ? "error" : "warn"}>{r}</li>)}</ul>}
      <div className="stat-grid">
        <div><span>Regra</span><b className={pnlClass(st.totalRet)}>{pct(st.totalRet, 0)}</b><small>só segurar {pct(st.bhRet, 0)}</small></div>
        <div><span>Pior queda</span><b>{pct(st.mdd, 0)}</b><small>só segurar {pct(st.bhMdd, 0)}{ref ? `; teste ${pct(ref.mdd, 0)}` : ""}</small></div>
        <div><span>Queda agora</span><b className={st.curDD < -0.1 ? "warn" : ""}>{pct(st.curDD, 0)}</b><small>{st.daysUnderwater} dias sem novo pico</small></div>
        <div><span>12 meses</span><b className={pnlClass(st.last12?.strat ?? 0)}>{st.last12 ? pct(st.last12.strat, 0) : "-"}</b><small>{st.last12 ? `só segurar ${pct(st.last12.bh, 0)}` : ""}</small></div>
        <div><span>Operações</span><b>{st.count}</b><small>acerto {fmt(st.win * 100, 0)}%{ref ? ` (teste ${fmt(ref.win * 100, 0)}%)` : ""}</small></div>
        <div><span>Ganho e perda média</span><b>{pct(st.avgWin, 0)} / {pct(st.avgLoss, 1)}</b><small>perdas seguidas: {st.streakNow} (máx. {st.streakMax}{ref ? `; teste ${ref.streak}` : ""})</small></div>
      </div>
      <ul className="events trades">{st.trades.slice(0, 6).map((t) => (
        <li key={t.entry}><div className="ev-top"><span className="muted">{day(t.entry)} a {t.exit ? day(t.exit) : "hoje"}</span><span className="muted small">{t.days} dias</span><span className={`ev-ret ${pnlClass(t.ret)}`}>{pct(t.ret)}</span></div></li>))}</ul>
      <Note>Desde {day(st.since)} ({fmt(st.years, 1)} anos), seguindo a regra à risca com a fatia cheia, à vista e 0,1% de taxa. &quot;Teste&quot; é o backtest até 07/2024. A regra perde o sentido se a queda ou as perdas seguidas passarem bem do teste.</Note>
    </Fold>
  );
}
