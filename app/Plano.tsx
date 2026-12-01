"use client";
// Meu plano: como estou (5 pilares), o que corrigir e arrumar os dados. Visual da amostra aprovada em 01/12/2026
import { useState, type ReactNode } from "react";
import { CheckCircle2, FileWarning, Lightbulb } from "lucide-react";
import { monthLabel, todayBR } from "@/lib/gastos";
import { FAIXAS, type Destino, type Pilar, type Problema } from "@/lib/plano";
import { isReadOnly } from "@/lib/paths";
import { saveSetup } from "./gastosShared";
import { tell } from "./Dialog";
import { ancora, usePlano, type Aviso, type Money } from "./planoData";
import { EST, valorDe } from "./PlanoCard";
import { Badge, Button, Card, Fold, List, ListRow, Section, Sheet, brl } from "./ui";

export type Ir = (go: Exclude<Destino, "plano">, opt?: { open?: string; anchor?: string }) => void;
const p100 = (v: number) => `${Math.round(v * 100)}%`;
const REGRA: Record<Pilar["id"], string> = {
  sobra: `Em dia: sobra ${p100(FAIXAS.sobraOk)} ou mais do que entra. Atenção: menos que isso. Problema: sai mais do que entra.`,
  contas: `Em dia: nada atrasado e o saldo cobre os próximos ${FAIXAS.dias} dias. Atenção: vence algo em ${FAIXAS.perto} dias com o saldo apertado, ou falta conferir um pagamento. Problema: conta atrasada ou saldo que não cobre.`,
  dividas: `Em dia: as parcelas do mês que vem somam até ${p100(FAIXAS.dividaOk)} da renda média. Atenção: até ${p100(FAIXAS.dividaMax)}. Problema: acima disso, ou fatura vencida.`,
  reserva: `Em dia: a meta de meses está completa. Atenção: já cobre ${FAIXAS.reservaMin} mês. Problema: não cobre 1 mês de gasto.`,
  metas: "Em dia: as metas com prazo cabem na sobra média. Atenção: pedem mais do que sobra. Problema: o prazo de alguma passou.",
};
// ---------- tela ----------
export default function Plano({ money, onGo }: { money: Money; onGo: Ir }) {
  // adiar aparece na hora; a gravacao vem depois (o banco pode estar sem rede)
  const [snooze, setSnooze] = useState<Record<string, string> | null>(null);
  const plan = snooze ? { ...money.setup.plan, snooze } : money.setup.plan;
  const [memo, setMemo] = useState(plan);
  if (memo !== plan && JSON.stringify(memo) !== JSON.stringify(plan)) setMemo(plan);
  const data = usePlano(money, memo);
  const [pil, setPil] = useState<Pilar | null>(null);
  const [adiar, setAdiar] = useState<Problema | null>(null);
  const [mes, setMes] = useState<string | null>(null);
  const ro = isReadOnly();

  const gravaSnooze = (next: Record<string, string>) => {
    // so os que ainda valem (nao deixa lixo no banco)
    const hoje = todayBR();
    const s = Object.fromEntries(Object.entries(next).filter(([, d]) => d > hoje));
    const antes = snooze;
    setSnooze(s);
    // troca o mapa inteiro: com merge, uma chave removida continuaria gravada
    void (async () => saveSetup({ plan: { ...money.setup.plan, snooze: s } }, ["plan"]))().catch((e) => { setSnooze(antes); void tell(`Não salvou: ${String(e)}`); });
  };
  const ate = (dias: number) => new Date(Date.parse(`${todayBR()}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
  const fechaAdiar = (dias: number) => { if (adiar) gravaSnooze({ ...(plan?.snooze ?? {}), [adiar.id]: ate(dias) }); setAdiar(null); };
  const volta = (id: string) => { const s = { ...(plan?.snooze ?? {}) }; delete s[id]; gravaSnooze(s); };
  const abre = (p: Problema) => (p.go === "plano" ? setMes(p.open ?? null) : onGo(p.go, { anchor: ancora(p) }));
  const abreAviso = (x: Aviso) => x.go !== "plano" && onGo(x.go, { open: x.open, anchor: x.anchor });
  const linha = (x: Aviso, icon: ReactNode, tone: "info" | "warn") => <ListRow key={x.id} icon={icon} iconTone={tone} title={x.text} sub={x.who} onClick={() => abreAviso(x)} />;
  const projMes = mes ? data.proj.meses.find((x) => x.m === mes) : undefined;

  return (
    <div className="pl">
      <header className="pl-head"><h1>Meu plano</h1><p>{data.resumo}</p></header>

      <Section title="Situação" info={<>Cada pilar lê os números que você já tem no site. As faixas são do site, não são norma oficial. Toque num pilar para ver a conta.</>}
        action="toque para ver a conta">
        <div className="pl-pils">
          {data.pilares.map((p) => (
            <button key={p.id} type="button" className="pl-pil" onClick={() => setPil(p)}>
              <span className="pl-pil-t"><b>{p.nome}</b><small>{p.frase}</small></span>
              <span className="pl-pil-v"><b>{p.num}</b><Badge tone={EST[p.estado].tone}>{EST[p.estado].t}</Badge></span>
            </button>
          ))}
        </div>
      </Section>

      <div className="pl-cols">
        <div className="pl-col">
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

        <div className="pl-col">
          <Section title="Arrumar os dados" count={data.dados.length}>
            {data.dados.length ? <List>{data.dados.map((x) => linha(x, <FileWarning size={18} />, "info"))}</List>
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
          <p className="pl-note">{REGRA[pil.id]} Faixas do site, não são norma oficial.</p>
        </>}
      </Sheet>
      <Sheet open={!!adiar} onClose={() => setAdiar(null)} title="Adiar até quando?">
        {adiar && <><p className="pl-sh-f">{adiar.titulo}</p>
          <div className="pl-adiar">{[7, 15, 30].map((d) => <Button key={d} block onClick={() => fechaAdiar(d)}>{d} dias (até {fmtDia(ate(d))})</Button>)}</div></>}
      </Sheet>
      <Sheet open={!!projMes} onClose={() => setMes(null)} title={projMes ? monthLabel(projMes.m, true) : undefined}>
        {projMes && <>
          <dl className="pl-conta">
            <div><dt>Saldo no começo</dt><dd>{brl(projMes.ini)}</dd></div>
            {projMes.linhas.map((l) => <div key={l.id}><dt>{l.label}</dt><dd className={l.v > 0 ? "pos" : undefined}>{l.v > 0 ? "+" : ""}{brl(l.v)}</dd></div>)}
            <div className="tot"><dt>Fecha com</dt><dd className={projMes.fim < 0 ? "neg" : undefined}>{brl(projMes.fim)}</dd></div>
          </dl>
          <p className="pl-note">{data.proj.premissas.join(" ")}</p>
        </>}
      </Sheet>
    </div>
  );
}
const fmtDia = (d?: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
