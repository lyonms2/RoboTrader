"use client";
// Meu plano: como estou (5 pilares), o que corrigir e arrumar os dados. Visual da amostra aprovada em 01/12/2026
import { doc, setDoc } from "firebase/firestore";
import { useState, type ReactNode } from "react";
import { CalendarCheck, CheckCircle2, FileWarning, Lightbulb } from "lucide-react";
import { USO_VALE, monthLabel, todayBR, type GastosSetup } from "@/lib/gastos";
import { FAIXAS, type Destino, type Pilar, type Problema } from "@/lib/plano";
import { P, isReadOnly } from "@/lib/paths";
import { db } from "@/lib/firebaseClient";
import { saveMonth, saveSetup } from "./gastosShared";
import { tell } from "./Dialog";
import { ancora, usePlano, type Aviso, type Money } from "./planoData";
import PlanoOpcoes, { ReservaMeses } from "./PlanoOpcoes";
import PlanoPassos from "./PlanoPassos";
import FechamentoSheet from "./Fechamento";
import { mesesFechados } from "@/lib/fechamento";
import PlanoProj from "./PlanoProj";
import { EST, valorDe } from "./PlanoCard";
import { Badge, Button, Card, Fold, List, ListRow, Section, Sheet } from "./ui";

export type Ir = (go: Exclude<Destino, "plano">, opt?: { open?: string; anchor?: string }) => void;
const p100 = (v: number) => `${Math.round(v * 100)}%`;
const REGRA: Record<Exclude<Pilar["id"], "sobra">, string> = {
  contas: `Em dia: nada atrasado e o saldo cobre os próximos ${FAIXAS.dias} dias. Atenção: vence algo em ${FAIXAS.perto} dias com o saldo apertado, ou falta conferir um pagamento. Problema: conta atrasada ou saldo que não cobre.`,
  dividas: `Em dia: as parcelas do mês que vem somam até ${p100(FAIXAS.dividaOk)} da renda média. Atenção: até ${p100(FAIXAS.dividaMax)}. Problema: acima disso, ou fatura vencida.`,
  reserva: `Em dia: a meta de meses está completa. Atenção: já cobre ${FAIXAS.reservaMin} mês. Problema: não cobre 1 mês de gasto.`,
  metas: "Em dia: as metas com prazo cabem na sobra média. Atenção: pedem mais do que sobra. Problema: o prazo de alguma passou.",
};
const regra = (id: Pilar["id"], alvo: number = FAIXAS.sobraOk) => (id === "sobra" ? `Em dia: sobra ${p100(alvo)} ou mais do que entra (você escolhe em Do meu jeito). Atenção: menos que isso. Problema: sai mais do que entra.` : REGRA[id]);
// ---------- tela ----------
export default function Plano({ money, onGo }: { money: Money; onGo: Ir }) {
  // adiar e mudar a ordem aparecem na hora; a gravacao vem depois (o banco pode estar sem rede)
  const [local, setLocal] = useState<GastosSetup["plan"] | null>(null);
  const plan = local ?? money.setup.plan;
  const data = usePlano(money, plan);
  const [pilId, setPil] = useState<Pilar["id"] | null>(null);
  const pil = data.pilares.find((p) => p.id === pilId) ?? null;
  const [adiar, setAdiar] = useState<Problema | null>(null);
  const [mes, setMes] = useState<string | null>(null);
  const ro = isReadOnly();
  const [fx, setFx] = useState<string | null>(null);
  const fechados = mesesFechados(money.months);

  const grava = (next: NonNullable<GastosSetup["plan"]>) => {
    const antes = local;
    setLocal(next);
    // troca o mapa inteiro: com merge, uma chave removida continuaria gravada
    void (async () => saveSetup({ plan: next }, ["plan"]))().catch((e) => { setLocal(antes); void tell(`Não salvou: ${String(e)}`); });
  };
  // a meta da reserva tambem mora no alvo da alocacao: as duas telas mostram o mesmo numero
  const gravaReserva = (v: number) => {
    grava({ ...plan, reservaMeses: v });
    if (money.cfg.target && !ro) void setDoc(doc(db(), P("config/main")), { target: { reserveMonths: v } }, { merge: true }).catch(() => undefined);
  };
  const gravaSnooze = (next: Record<string, string>) => {
    // so os que ainda valem (nao deixa lixo no banco)
    const hoje = todayBR();
    const s = Object.fromEntries(Object.entries(next).filter(([, d]) => d > hoje));
    grava({ ...plan, snooze: s });
  };
  // resposta de um toque em "Arrumar os dados": some na hora e grava depois
  const [feitos, setFeitos] = useState<string[]>([]);
  const dados = data.dados.filter((x) => !feitos.includes(x.id));
  const responde = (x: Aviso, a: NonNullable<Aviso["acoes"]>[number]) => {
    if (a.kind === "ir") { abreAviso(x); return; }
    setFeitos((l) => [...l, x.id]);
    if (a.kind === "comum") { grava({ ...plan, comum: [...new Set([...(plan?.comum ?? []), a.ref])] }); return; }
    const erro = (e: unknown) => { setFeitos((l) => l.filter((y) => y !== x.id)); void tell(`Não salvou: ${String(e)}`); };
    void (async () => (a.kind === "vale"
      ? saveSetup({ fixos: money.setup.fixos.map((f) => (f.id === a.ref ? { ...f, uso: USO_VALE } : f)) })
      : saveMonth(a.m!, (money.months[a.m!]?.items ?? []).map((g) => (g.id === a.ref ? { ...g, umaVez: true } : g)))))().catch(erro);
  };
  const ate = (dias: number) => new Date(Date.parse(`${todayBR()}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
  const fechaAdiar = (dias: number) => { if (adiar) gravaSnooze({ ...(plan?.snooze ?? {}), [adiar.id]: ate(dias) }); setAdiar(null); };
  const volta = (id: string) => { const s = { ...(plan?.snooze ?? {}) }; delete s[id]; gravaSnooze(s); };
  const verMes = (m?: string) => { if (m) setMes(m); rola("pl-proj"); };
  const abre = (p: Problema) => (p.go === "plano" ? verMes(p.open) : onGo(p.go, { anchor: ancora(p) }));
  const abreAviso = (x: Aviso) => x.go !== "plano" && onGo(x.go, { open: x.open, anchor: x.anchor });
  const linha = (x: Aviso, icon: ReactNode, tone: "info" | "warn") => <ListRow key={x.id} icon={icon} iconTone={tone} title={x.text} sub={x.who} onClick={() => abreAviso(x)} />;
  const rola = (id: string) => { const el = document.getElementById(id); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80 }); };

  return (
    <div className="pl">
      <header className="pl-head"><h1>Meu plano</h1><p>{data.resumo}</p>
        {fechados[0] && <Button size="sm" icon={<CalendarCheck size={16} aria-hidden="true" />} onClick={() => setFx(fechados[0])}>Fechamento de {monthLabel(fechados[0], true).split(" de ")[0].toLowerCase()}</Button>}</header>

      <Section title="Situação" info={<>Cada pilar lê os números que você já tem no site. As faixas são do site, não são norma oficial. Toque num pilar para ver a conta.</>}
        action="toque para ver a conta">
        <div className="pl-pils">
          {data.pilares.map((p) => (
            <button key={p.id} type="button" className="pl-pil" onClick={() => setPil(p.id)}>
              <span className="pl-pil-t"><b>{p.nome}</b><small>{p.frase}</small></span>
              <span className="pl-pil-v"><b>{p.num}</b><Badge tone={EST[p.estado].tone}>{EST[p.estado].t}</Badge></span>
            </button>
          ))}
        </div>
      </Section>

      <div className="pl-cols">
        <div className="pl-col a">
          <Section title="O que corrigir" count={data.problemas.length} action="do mais grave ao mais caro"
            info={<>Um problema some sozinho quando os dados mostram que foi resolvido. &quot;Adiar&quot; só esconde até a data escolhida.</>}>
            {data.problemas.length ? (
              <div className="pl-probs">
                {data.problemas.map((p, i) => (
                  <article key={p.id} className={p.grave === 1 ? "pl-prob g1" : "pl-prob"}>
                    <div className="pl-prob-h"><b>{p.titulo}</b>{p.valor !== null && <b className={p.grave === 3 ? "pl-v warn" : "pl-v neg"}>{valorDe(p)}</b>}</div>
                    <p>{p.motivo}</p>
                    <div className="pl-prob-b">
                      <Button variant={i === 0 ? "primary" : "secondary"} onClick={() => abre(p)}>{p.acao}</Button>
                      {!ro && <Button variant="ghost" onClick={() => setAdiar(p)}>Adiar</Button>}
                    </div>
                  </article>
                ))}
              </div>
            ) : <Card><p className="home-empty"><CheckCircle2 size={16} aria-hidden="true" /> {data.adiados.length ? "Nada além do que você adiou." : data.pilares.filter((p) => p.estado === "dados").length >= 4 ? "Ainda não dá para dizer: faltam dados." : "Nada para corrigir agora."}</p></Card>}
          </Section>
          {data.adiados.length > 0 && (
            <Fold title="Adiados" count={data.adiados.length} countTone="neutral">
              <List>{data.adiados.map((p) => (
                <ListRow key={p.id} title={p.titulo} sub={`volta em ${fmtDia(plan?.snooze?.[p.id])}`} value={p.valor !== null ? valorDe(p) : undefined}
                  trailing={ro ? undefined : <Button variant="link" size="sm" onClick={() => volta(p.id)}>trazer de volta</Button>} />
              ))}</List>
            </Fold>
          )}
        </div>

        <div className="pl-col b">
          <PlanoProj data={data} sel={mes} onSel={setMes} onDados={() => rola("pl-dados")} />
          <PlanoPassos data={data} plan={plan} onPlan={ro ? undefined : grava} />
          {!ro && <PlanoOpcoes plan={plan} reservaMeses={data.input.reserveMeta ?? FAIXAS.reservaMeta} gasto={data.input.spend} onPlan={grava} onReserva={gravaReserva} />}
        </div>
        <div className="pl-col c">
          <Section id="pl-dados" title="Arrumar os dados" count={dados.length}>
            {dados.length ? <List>{dados.map((x) => (x.acoes ? (
                <div key={x.id} className="pl-resp"><span>{x.text}</span>{!ro && <div>{x.acoes.map((a) => <Button key={a.label} size="sm" onClick={() => responde(x, a)}>{a.label}</Button>)}</div>}</div>
              ) : linha(x, <FileWarning size={18} />, "info")))}</List>
              : <Card><p className="home-empty"><CheckCircle2 size={16} aria-hidden="true" /> Os dados estão em dia.</p></Card>}
            <p className="pl-note">Não é problema de dinheiro: só deixa os números mais certos.</p>
          </Section>
          {data.dicas.length > 0 && <Fold title="Bom saber" count={data.dicas.length} countTone="neutral"><List>{data.dicas.map((x) => linha(x, <Lightbulb size={18} />, "info"))}</List></Fold>}
        </div>
      </div>
      <p className="pl-note">Organização dos seus próprios números, não é recomendação de investimento.</p>

      <Sheet open={!!pil} onClose={() => setPil(null)} title={pil?.nome}>
        {pil && <>
          <div className="pl-sh-top"><b>{pil.num === "-" ? "Sem número ainda" : pil.num}</b><Badge tone={EST[pil.estado].tone}>{EST[pil.estado].t}</Badge></div>
          <p className="pl-sh-f">{pil.frase}</p>
          {pil.conta.length > 0 && <dl className="pl-conta">{pil.conta.map(([a, b], i) => <div key={i}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>}
          {pil.id === "reserva" && !ro && <ReservaMeses meses={data.input.reserveMeta ?? FAIXAS.reservaMeta} gasto={data.input.spend} onSave={gravaReserva} />}
          <p className="pl-note">{regra(pil.id, plan?.sobraAlvo)} Faixas do site, não são norma oficial.</p>
        </>}
      </Sheet>
      <FechamentoSheet money={money} mes={fx} onMes={setFx} onClose={() => setFx(null)} />
      <Sheet open={!!adiar} onClose={() => setAdiar(null)} title="Adiar até quando?">
        {adiar && <><p className="pl-sh-f">{adiar.titulo}</p>
          <div className="pl-adiar">{[7, 15, 30].map((d) => <Button key={d} block onClick={() => fechaAdiar(d)}>{d} dias (até {fmtDia(ate(d))})</Button>)}</div></>}
      </Sheet>
    </div>
  );
}
const fmtDia = (d?: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
