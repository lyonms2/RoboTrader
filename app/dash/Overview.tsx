"use client";
import { useState, type ReactNode } from "react";
import { ArrowDownLeft, Bitcoin, Bot, CalendarClock, CheckCircle2, ChevronRight, Coins, Lightbulb, Plus, TrendingDown, TrendingUp, TriangleAlert, Wallet, X } from "lucide-react";
import { allocOf } from "@/lib/positions";
import { allocationBlocks, walletNotices } from "@/lib/allocation";
import { walletAddresses, walletKey } from "@/lib/addresses";
import { DEFAULT_PARAMS, decide } from "@/lib/strategy";
import { SYMBOLS, type AppConfig, type LatestDoc, type FichaDoc, type LighterSyncDoc, type WalletDoc } from "@/lib/types";
import { HomeHero, MoneyMix, NetWorthBlock, NextPayments } from "../OverviewBlocks";
import { Button, Card, EmptyState, List, ListRow, Section, Stat, Stats } from "../ui";
import { useShowCrypto } from "../cryptoPref";
import type { Sub as FinSub } from "../FinanceCard";
import { saveSetup } from "../gastosShared";
import { PlanoCard } from "../PlanoCard";
import FechamentoSheet, { FechamentoAviso } from "../Fechamento";
import { isReadOnly } from "@/lib/paths";
import PrimeirosPassos from "../PrimeirosPassos";
import { usePlano, type Money } from "../planoData";
import { type Prices } from "../usePrices";
import Note from "../Note";
import { TabId, ago, fmt, fmtPx, fmtQty, openPnl, ordered, pnlClass, priceOf, signed } from "./util";

// Visao geral: patrimonio, o que fazer hoje, alocacao e posicoes do robo
// Visao geral: patrimonio, o que fazer hoje, o mes e os proximos pagamentos, evolucao e, depois, o robo e a cripto
export function Overview({ member, askCrypto, cfg, latest, prices, wallet, fichas, sync, onTab, money, onFin, onLaunch }: {
  member?: boolean; askCrypto?: (v: boolean) => void; // membro que ainda nao disse se usa cripto: cartao no topo
  cfg: AppConfig; latest: LatestDoc[]; prices: Prices; wallet: WalletDoc | null; fichas: FichaDoc | null;
  sync: LighterSyncDoc | null; onTab: (t: TabId) => void; money: Money; onFin: (s: FinSub | "loans" | "recv", open?: string, anchor?: string) => void; onLaunch?: () => void;
}) {
  const params = { ...DEFAULT_PARAMS, reentry: cfg.reentry };
  const showCrypto = useShowCrypto();
  const [fx, setFx] = useState<string | null>(null); // fechamento do mes aberto
  const [visto, setVisto] = useState(false);
  const marca = (m: string) => { if (!isReadOnly()) void saveSetup({ plan: { ...money.setup.plan, fechado: m } }, ["plan"]).catch(() => undefined); };
  const [allTodo, setAllTodo] = useState(false);
  // Posicoes do robo e lucro aberto
  let open = 0;
  let invested = 0;
  let unknown = false;
  const rows: { symbol: string; pos: number; avg: number; price: number; usdt: number; pct: number }[] = [];
  for (const symbol of ordered(Object.keys(cfg.weights))) {
    const p = priceOf(symbol, latest, prices);
    const pos = cfg.positions[symbol] ?? 0;
    if (!p || !(pos > 0)) continue;
    const avg = cfg.avgPrice?.[symbol] ?? 0;
    const r = openPnl(cfg, symbol, p.price);
    open += r.usdt;
    unknown ||= !r.known;
    invested += pos * avg;
    rows.push({ symbol, pos, avg, price: p.price, usdt: r.usdt, pct: r.pct });
  }
  const realized = Object.values(cfg.realized ?? {}).reduce((a, b) => a + b, 0);

  // O que fazer hoje: sinais do robo, acoes das fichas e avisos da carteira
  type Todo = { tone: "buy" | "sell" | "warn" | "info"; who: string; text: string; tab: TabId; fin?: FinSub | "loans" | "recv"; prio?: number; id?: string; open?: string; anchor?: string };
  const todo: Todo[] = [];
  // Sinais do robo: uma linha so (os detalhes ficam na aba Robo). Previas nao entram aqui
  const sigs: { coin: string; sell: boolean; usd: number }[] = [];
  for (const l of member ? [] : [...latest].sort((a, b) => SYMBOLS.indexOf(a.symbol) - SYMBOLS.indexOf(b.symbol))) {
    const capital = cfg.capitalUsdt * (cfg.weights[l.symbol] ?? 0);
    const d = decide(l.state, capital, cfg.positions[l.symbol] ?? 0, params);
    if (d.qty > 0) sigs.push({ coin: l.symbol.replace("USDT", ""), sell: d.kind === "VENDER_TUDO" || d.kind === "VENDER_PARTE", usd: d.qty * l.state.close });
  }
  if (sigs.length) {
    const part = (sell: boolean) => { const x = sigs.filter((s) => s.sell === sell); return x.length ? `${sell ? "vender" : "comprar"} ${x.map((s) => s.coin).join(", ")} (~$${fmt(x.reduce((t, s) => t + s.usd, 0))})` : ""; };
    todo.push({ tone: sigs.every((s) => s.sell) ? "sell" : sigs.every((s) => !s.sell) ? "buy" : "warn", who: "Robô", prio: 2,
      text: `${sigs.length} ${sigs.length > 1 ? "sinais" : "sinal"} no fechamento das 21:00: ${[part(true), part(false)].filter(Boolean).join("; ")}`, tab: "sinais" });
  }
  // Fichas dos tokens: uma linha so
  const acts = (fichas?.items ?? []).filter((f) => !SYMBOLS.includes(`${f.symbol}USDT`) && f.situacao
    && (["entrada", "entrada_metade", "saida", "reduzir", "sem_vaga"].includes(f.situacao.code) || f.action));
  if (acts.length) todo.push({ tone: "info", who: "Tokens", prio: 3, tab: "sinais",
    text: acts.slice(0, 4).map((f) => `${f.symbol}: ${f.situacao!.label.toLowerCase()}`).join(" - ") + (acts.length > 4 ? ` e mais ${acts.length - 4}` : "") });
  if (wallet) for (const n of walletNotices(wallet)) if (n.level !== "info") todo.push({ tone: "warn", who: "Carteira", prio: 3, text: n.text, tab: "carteira" });
  if (unknown && !member) todo.push({ tone: "info", who: "Robô", prio: 3, text: "há posição sem preço médio: informe-o em Carteira > Meus tokens para ver o lucro", tab: "sinais" });
  if (sync?.shorts.length) todo.push({ tone: "warn", who: "Lighter", prio: 3, text: `posição vendida (${sync.shorts.join(", ")}) fica fora da conta`, tab: "carteira" });
  // Financas: so o que tem data; problemas, dados a arrumar e dicas ficam em Meu plano
  const plano = usePlano(money);
  const primeiro = plano.problemas[0]?.id; // o nº 1 ja aparece no cartao da situacao
  for (const x of plano.agenda) if (!x.problema || x.problema !== primeiro)
    todo.push({ tone: x.tone, who: x.who, text: x.text, tab: "financas", fin: x.go === "plano" ? "lanc" : x.go, prio: 1, id: x.id, open: x.open, anchor: x.anchor });
  // Contra poluicao: tira os dispensados neste mes, os mais urgentes primeiro, no maximo 4 (o resto em "ver todos")
  const nowMonth = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 7);
  const idOf = (t: Todo) => t.id ?? (t.tab === "financas" ? `${t.who}:${t.text}` : null);
  const dismissed = money.setup.dismissed ?? {};
  const prioOf = (t: Todo) => t.prio ?? (t.tab !== "financas" ? (t.tone === "info" ? 3 : 0) : 2);
  const visible = todo.filter((t) => { const i = idOf(t); return !i || dismissed[i] !== nowMonth; }).map((t, i) => ({ t, i })).sort((x, y) => prioOf(x.t) - prioOf(y.t) || x.i - y.i).map((x) => x.t);
  const dismiss = async (t: Todo) => {
    const i = idOf(t);
    if (!i) return;
    const keep = Object.fromEntries(Object.entries(dismissed).filter(([, v]) => v === nowMonth));
    await saveSetup({ dismissed: { ...keep, [i]: nowMonth } });
  };

  const total = wallet && wallet.address === walletKey(walletAddresses(cfg)) ? wallet.total : null;
  const blocks = total !== null && wallet ? allocationBlocks(wallet, cfg, latest, fichas) : [];
  const alloc = allocOf(cfg);
  const pctOf = (v: number) => (total ? `${fmt((v / total) * 100, 1)}%` : "");
  const hasMoney = !!(cfg.finance?.length || Object.keys(money.months).length || money.setup.cards.length || money.setup.loans.length);
  const go = (t: Todo) => (t.fin ? onFin(t.fin, t.open, t.anchor) : onTab(t.tab));
  const toMes = () => onFin("lanc");
  // numeros do cripto (dolar): carteira e, para o dono, o robo
  const usd = (v: number, tone?: boolean) => <span className={`ui-money size-md${tone ? ` ${pnlClass(v)}` : ""}`}>{tone ? signed(v) : `$${fmt(v)}`}</span>;
  const cryptoStats = (
    <Stats scroll cols={member ? 1 : 4}>
      <Stat label="Carteira cripto" value={total !== null ? usd(total) : "-"}
        hint={total === null ? "cadastre as carteiras" : member ? "suas carteiras" : `núcleo $${fmt(cfg.capitalUsdt)}`} />
      {!member && <>
        <Stat label="Lucro aberto (robô)" value={usd(open, true)} hint={invested > 0 ? `${signed((open / invested) * 100, 1)}% sobre $${fmt(invested)}` : "sem posição"} />
        <Stat label="Realizado" value={usd(realized, true)} hint="vendas registradas" />
        <Stat label="Total" value={usd(open + realized, true)} hint="sem taxas e funding" />
      </>}
    </Stats>
  );
  const LIMIT = 4;
  const shown = allTodo ? visible : visible.slice(0, LIMIT);

  return (
    <div className="home">
      {askCrypto && (
        <Card className="home-ask">
          <span className="home-ask-ico" aria-hidden="true"><Bitcoin size={22} /></span>
          <div className="home-ask-txt"><b>Você usa criptomoedas?</b>
            <span>Se não usa, o site esconde carteira, cotações e categorias de cripto. Dá para mudar depois em Minha conta.</span></div>
          <div className="home-ask-acts">
            <Button variant="primary" size="sm" onClick={() => askCrypto(true)}>Sim, uso</Button>
            <Button size="sm" onClick={() => askCrypto(false)}>Não, esconder</Button>
          </div>
        </Card>
      )}
      <PrimeirosPassos money={money} onIr={(tela, anchor) => onFin(tela, undefined, anchor)} onLaunch={onLaunch} />
      {hasMoney ? (
        <HomeHero {...money} start={money.cfg.nwStart ?? null} onPat={() => onFin("bens")} onMes={toMes}>
          <PlanoCard data={plano} onOpen={() => onTab("plano")} />
          {!visto && <FechamentoAviso money={money} onVer={(m) => { setFx(m); marca(m); }} onFechar={(m) => { setVisto(true); marca(m); }} />}
        </HomeHero>
      ) : (
        <Card>
          <EmptyState title="Comece por aqui" text="Siga os primeiros passos ou lance um gasto: o patrimônio, a reserva e as contas aparecem aqui."
            action={onLaunch && <Button variant="primary" icon={<Plus size={18} aria-hidden="true" />} onClick={onLaunch}>Lançar</Button>} />
        </Card>
      )}

      <FechamentoSheet money={money} mes={fx} onMes={setFx} onClose={() => { setFx(null); setVisto(true); }} />

      <div className="home-two">
        <Section title="Para hoje" count={visible.length}
          info={<>Só o que tem data. O resto (problemas, dados a arrumar e dicas) fica em Meu plano. Toque num item para abrir; o X esconde o aviso até o mês que vem.{member ? "" : " Sinais do robô valem só no fechamento diário (21:00 de Brasília)."}</>}
          action={visible.length > LIMIT && <Button variant="link" size="sm" onClick={() => setAllTodo(!allTodo)}>{allTodo ? "ver menos" : "ver todos"}</Button>}>
          {visible.length ? (
            <List>
              {shown.map((t, i) => {
                const k = kindOf(t);
                return (
                  <div key={i} className="home-todo">
                    <ListRow icon={k.icon} iconTone={k.tone} title={t.text} sub={t.who} onClick={() => go(t)} chevron={!idOf(t)} />
                    {idOf(t) && <Button variant="icon" className="home-todo-x" aria-label="Dispensar até o mês que vem" title="Dispensar até o mês que vem"
                      icon={<X size={16} aria-hidden="true" />} onClick={() => dismiss(t)} />}
                  </div>
                );
              })}
            </List>
          ) : (
            <Card><p className="home-empty"><CheckCircle2 size={16} aria-hidden="true" /> Nada para hoje: nenhum outro pagamento vencido ou vencendo.</p></Card>
          )}
        </Section>

        {hasMoney && <NextPayments months={money.months} setup={money.setup} onMes={toMes} />}
      </div>

      {hasMoney && <NetWorthBlock {...money} />}
      {hasMoney && <MoneyMix {...money} />}

      {showCrypto && <Section title="Cripto" action={<Button variant="link" size="sm" onClick={() => onTab("carteira")}>ver cripto <ChevronRight size={14} aria-hidden="true" /></Button>}>
        {cryptoStats}
      </Section>}

      {!member && <details className="more-block">
        <summary>Alocação e posições do robô</summary>
        <div className="two-col">
        <section className="card">
          <h2>Alocação</h2>
          {blocks.length ? (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Bloco</th><th>Alvo</th><th>Real</th><th>Diferença</th></tr></thead>
                <tbody>
                  {blocks.map((b) => (
                    <tr key={b.name}>
                      <td><b>{b.name}</b><div className="muted small">{b.hint}</div></td>
                      <td>{b.target === null ? "o resto" : `$${fmt(b.target)}`}<div className="muted small">{b.target === null ? "" : pctOf(b.target)}</div></td>
                      <td>${fmt(b.real)}<div className="muted small">{pctOf(b.real)}</div></td>
                      <td className={b.target !== null && Math.abs(b.real - b.target) > Math.max(5, 0.1 * (total ?? 0)) ? "warn" : "muted"}>
                        {b.target === null ? "-" : signed(b.real - b.target)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Cadastre as carteiras na engrenagem de Cripto e clique em &quot;Atualizar&quot;.</p>
          )}
          <Note>Divisão: núcleo {fmt(alloc.core * 100, 0)}% / satélite {fmt(alloc.satellite * 100, 0)}% (engrenagem em Cripto).</Note>
        </section>

        <section className="card">
          <h2>Posições do robô</h2>
          {rows.length ? (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Moeda</th><th>Posição</th><th>Preço médio</th><th>Agora</th><th>Lucro</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.symbol}>
                      <td><b>{r.symbol.replace("USDT", "")}</b></td><td>{fmtQty(r.pos)}</td>
                      <td>{r.avg > 0 ? fmtPx(r.avg) : "-"}</td><td>{fmtPx(r.price)}</td>
                      <td className={pnlClass(r.usdt)}>{r.avg > 0 ? `${signed(r.usdt)} (${signed(r.pct, 1)}%)` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Sem posição em BTC, ETH ou SOL.</p>
          )}
          <p className="muted small">Preço {prices.at ? `ao vivo (${ago(prices.at)})` : "do último cálculo"}.</p>
        </section>
        </div>
      </details>}
    </div>
  );
}

// Icone e cor de cada item de "Para hoje", pelo assunto (ou pelo tom, para os avisos inteligentes)
type Kind = { icon: ReactNode; tone: "pos" | "neg" | "warn" | "info" | "brand" };
function kindOf(t: { tone: "buy" | "sell" | "warn" | "info"; who: string }): Kind {
  const s = 18;
  switch (t.who) {
    case "Pagar": case "Vence": return { icon: <CalendarClock size={s} />, tone: "warn" };
    case "Receber": return { icon: <ArrowDownLeft size={s} />, tone: "pos" };
    case "Robô": return { icon: <Bot size={s} />, tone: t.tone === "sell" ? "neg" : t.tone === "buy" ? "pos" : "brand" };
    case "Tokens": return { icon: <Coins size={s} />, tone: "brand" };
    case "Carteira": case "Lighter": return { icon: <Wallet size={s} />, tone: "warn" };
  }
  if (t.tone === "warn") return { icon: <TriangleAlert size={s} />, tone: "warn" };
  if (t.tone === "buy") return { icon: <TrendingUp size={s} />, tone: "pos" };
  if (t.tone === "sell") return { icon: <TrendingDown size={s} />, tone: "neg" };
  return { icon: <Lightbulb size={s} />, tone: "info" };
}
