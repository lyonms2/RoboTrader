"use client";
import type { AppConfig, LatestDoc, WalletDoc, WalletHistoryDoc, WalletItem } from "@/lib/types";
import { walletNotices } from "@/lib/allocation";
import { walletTotals } from "@/lib/walletMath";
import { walletAddresses, walletKey } from "@/lib/addresses";
import { AllocationBar, HistoryLine, ProtocolBars } from "./WalletCharts";
import HoldingsCard, { holdings, holdingsSummary } from "./HoldingsCard";

import { useState } from "react";
import { auth } from "@/lib/firebaseClient";
import { isReadOnly } from "@/lib/paths";
import { ask, tell } from "./Dialog";
import { Button } from "./ui";
import Note from "./Note";
const fmt = (v: number, d = 2) => (Math.abs(v) < 0.5 / 10 ** d ? 0 : v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v: number, d = 2) => `${v > 0 ? "+" : ""}${fmt(v, d)}`;
const pnlClass = (v: number) => (v > 0 ? "pos" : v < 0 ? "neg" : "");
const pct = (v: number, total: number) => (total > 0 ? `${fmt((v / total) * 100, 1)}%` : "-");
const short = (a: string) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const COINS = ["BTC", "ETH", "SOL"] as const;

// Aba Carteira, de cima para baixo: resumo -> meus tokens -> composicao -> robo x carteira -> perpetuos
export default function WalletCard({ wallet, history, cfg, latest }: {
  wallet: WalletDoc | null; history: WalletHistoryDoc[]; cfg: AppConfig; latest: LatestDoc[];
}) {
  const addrs = walletAddresses(cfg);
  if (!addrs.length)
    return (
      <section className="card empty">
        <h2>Carteira</h2>
        <p className="muted">Cadastre os endereços públicos das suas carteiras (EVM 0x... ou Solana) na Configuração (engrenagem) para ver saldos,
          tokens e lucro aqui. Só leitura: nada e movimentado.</p>
      </section>
    );
  if (!wallet || wallet.address !== walletKey(addrs))
    return (
      <section className="card empty">
        <h2>Carteira</h2>
        <p className="muted">Ainda não lida. Clique em &quot;Atualizar&quot; (no alto desta página).</p>
      </section>
    );

  const total = wallet.total;
  const lt = wallet.lighter;
  const { byClass, perpExpo } = walletTotals(wallet);
  const sum = holdingsSummary(holdings(wallet, cfg.costBasis));
  const apps = new Map<string, WalletItem[]>();
  for (const i of [...wallet.items].sort((a, b) => b.value - a.value)) apps.set(i.app, [...(apps.get(i.app) ?? []), i]);
  const appRows = [...apps.entries()].map(([app, list]) => ({ app, list, value: list.reduce((s, i) => s + i.value, 0) }));
  if (lt) appRows.push({ app: "Lighter (perpétuos)", list: [], value: lt.value });
  appRows.sort((a, b) => b.value - a.value);
  const notices = walletNotices(wallet);
  const first = history[0];

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>Resumo da carteira</h2>
          <span className="muted small">{addrs.map(short).join(" + ")} - lida {new Date(wallet.at).toLocaleString("pt-BR")}</span>
        </div>
        <div className="kpis">
          <div><span>Patrimônio</span><b>${fmt(total)}</b>
            <small className={first ? pnlClass(total - first.total) : "muted"}>
              {first && history.length > 1 ? `${signed(total - first.total)} desde ${new Date(first.t).toLocaleDateString("pt-BR")}` : "evolução a partir do 2o dia"}
            </small></div>
          <div><span>Em tokens</span><b>${fmt(sum.tokens)}</b><small className="muted">{pct(sum.tokens, total)} - {sum.count} tokens</small></div>
          <div><span>Lucro / prejuízo dos tokens</span><b className={pnlClass(sum.pnl)}>{sum.known ? signed(sum.pnl) : "-"}</b>
            <small className="muted">{sum.cost > 0 ? `${signed((sum.pnl / sum.cost) * 100, 1)}% sobre $${fmt(sum.cost)}` : "informe os preços médios"}
              {sum.known < sum.count ? ` (${sum.known} de ${sum.count})` : ""}</small></div>
          <div><span>Em dólar</span><b>${fmt(byClass.stable)}</b><small className="muted">{pct(byClass.stable, total)} rendendo / parado</small></div>
        </div>
        {wallet.salto && <Salto s={wallet.salto} />}
        {notices.length > 0 && (
          <ul className="alerts small">
            {notices.map((n) => <li key={n.text} className={n.level === "info" ? "muted" : n.level}>{n.text}</li>)}
          </ul>
        )}
      </section>

      <HoldingsCard wallet={wallet} cfg={cfg} />

      <section className="card">
        <h2>Composição</h2>
        <AllocationBar byClass={byClass} />
        <div className="viz-grid">
          <ProtocolBars rows={appRows} total={total} />
          <HistoryLine history={history} />
        </div>
        <details className="history">
          <summary className="small">Detalhe por protocolo</summary>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Protocolo</th><th>Ativos</th><th>Valor</th><th>%</th></tr></thead>
              <tbody>
                {appRows.map((r) => (
                  <tr key={r.app}>
                    <td>{r.app}</td>
                    <td className="muted">{r.list.slice(0, 6).map((i) => `${i.symbol}${i.type !== "wallet" ? ` (${i.type})` : ""}`).join(", ") || "margem USDC"}</td>
                    <td>${fmt(r.value)}</td><td>{pct(r.value, total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="card">
        <h2>Robô x carteira</h2>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Moeda</th><th>Alvo do robô</th><th>Na carteira</th><th>Diferença</th></tr></thead>
            <tbody>
              {COINS.map((c) => {
                const l = latest.find((x) => x.symbol === `${c}USDT`);
                const target = l ? l.state.expo * (cfg.weights[`${c}USDT`] ?? 0) * cfg.capitalUsdt : 0;
                const real = byClass[c] + (perpExpo[c] ?? 0);
                const diff = real - target;
                return (
                  <tr key={c}>
                    <td><b>{c}</b></td>
                    <td>{l ? `$${fmt(target)}` : "-"}</td>
                    <td>${fmt(real)}</td>
                    <td className={Math.abs(diff) > Math.max(5, target * 0.25) ? "warn" : "muted"}>{signed(diff)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Note>Alvo = exposição do último fechamento x peso da moeda x capital do núcleo. Inclui saldo a vista e perpétuos.</Note>
      </section>

      {lt && lt.perps.length > 0 && (
        <section className="card">
          <h2>Perpétuos (Lighter)</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Par</th><th>Lado</th><th>Tamanho</th><th>Entrada</th><th>Valor</th><th>Lucro/prejuízo</th></tr></thead>
              <tbody>
                {lt.perps.map((p) => (
                  <tr key={p.symbol}>
                    <td>{p.symbol}</td><td className={p.side === "long" ? "pos" : "neg"}>{p.side === "long" ? "comprado" : "vendido"}</td>
                    <td>{p.size}</td><td>{fmt(p.entry)}</td><td>{fmt(p.notional)}</td>
                    <td className={pnlClass(p.pnl)}>{signed(p.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Margem ${fmt(lt.value)}, livre ${fmt(lt.available)}.</p>
        </section>
      )}
      <Note>
        Fontes: EVM pela Zerion (+ Lighter); Solana pela RPC pública + Jupiter (só tokens na carteira, sem posições DeFi da Solana). Só leitura.
      </Note>
    </>
  );
}

// Leitura que pulou para longe: a tela fica com a ultima boa. Mostra o que mudou e deixa aceitar na hora, se foi deposito ou saque
function Salto({ s }: { s: NonNullable<WalletDoc["salto"]> }) {
  const [busy, setBusy] = useState(false);
  const aceitar = async () => {
    if (!(await ask(`Você movimentou a carteira e o total certo é perto de $${fmt(s.total)}?`))) return;
    setBusy(true);
    try {
      const res = await fetch("/api/wallet", { method: "POST", headers: { Authorization: `Bearer ${await auth().currentUser!.getIdToken()}`, "Content-Type": "application/json" }, body: JSON.stringify({ aceitar: true }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) { await tell(`Não atualizou: ${String(e)}`); }
    setBusy(false);
  };
  return (
    <div className="chk-tip warn-tip small">
      <p><b>Leitura fora do comum, não usada:</b> o total veio ${fmt(s.total)}, e antes era ${fmt(s.de)}. O site mantém o valor anterior e só troca se continuar assim por 2 horas.</p>
      {!!s.mudou?.length && <ul>{s.mudou.map((m) => <li key={m.nome}>{m.nome}: de ${fmt(m.de)} para ${fmt(m.para)} (quantidade {fmt(m.qDe, 4)} → {fmt(m.qPara, 4)})</li>)}</ul>}
      {!isReadOnly() && <Button variant="link" size="sm" disabled={busy} onClick={() => void aceitar()}>{busy ? "Lendo de novo..." : "movimentei a carteira, usar a leitura nova"}</Button>}
    </div>
  );
}
