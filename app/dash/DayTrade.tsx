"use client";
// Day trade no papel: o que a regra fez hoje, o placar e as operacoes. So o dono ve; nada e comprado
import { Badge, Card, EmptyState, Fold, Progress, Section } from "../ui";
import { placarDt, REGRA_DT, TESTES_DT, type DayTradeDoc, type HojeDt, type OpDt } from "@/lib/daytrade";
import Note from "../Note";
import { ago, fmtPx } from "./util";

const DIA = 86_400_000;
export const pct = (v: number, d = 1, sinal = true) => `${sinal && v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
// o normal e guardado em retorno log: aqui vira a alta que o preco precisa passar
const alta = (normal: number) => Math.expm1(normal);
export const moeda = (s: string) => s.replace("USDT", "");
const data = (t: number) => new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });
export const cor = (v: number) => (v > 0 ? "dt-pos" : v < 0 ? "dt-neg" : "");
const ESTADO = { aguardando: ["espera as 7h", "neutral"], fora: ["fora hoje", "neutral"], comprado: ["comprado no papel", "pos"], encerrado: ["já saiu", "info"] } as const;

function titulo(hoje: HojeDt[]): string {
  const c = hoje.filter((h) => h.estado === "comprado").map((h) => moeda(h.symbol));
  if (c.length) return `Comprado em ${c.join(" e ")}`;
  if (hoje.some((h) => h.estado === "encerrado")) return "Já saiu hoje";
  return hoje.some((h) => h.estado === "aguardando") ? "Decide às 7h" : "Fora hoje";
}

export default function DayTrade({ doc }: { doc: DayTradeDoc | null }) {
  const p = placarDt(doc?.ops ?? []);
  const hojeT = Math.floor(Date.now() / DIA) * DIA;
  const hoje = (doc?.hoje ?? []).filter((h) => h.dia === hojeT);
  return (
    <div className="pat-part dt">
      <div className="dv-hero">
        <span>Teste no papel, sem dinheiro</span>
        <b>{hoje.length ? titulo(hoje) : "Sem leitura de hoje"}</b>
        <p>{hoje.length ? "Entra às 7h se a moeda subiu desde as 21h mais que o normal de um dia inteiro. Sai às 21h." : "Toque em “Atualizar”, no topo, para calcular."}{doc ? ` Atualizado ${ago(doc.at)}.` : ""}</p>
      </div>

      {hoje.length > 0 && <Section title="Hoje"><Card>
        {hoje.map((h) => { const [t, tom] = ESTADO[h.estado]; const x = Math.max(0, h.forca / alta(h.normal)); return (
          <div key={h.symbol} className="dt-hoje">
            <div><b>{moeda(h.symbol)}</b><Badge tone={tom}>{t}</Badge><span className="dt-dir">{fmtPx(h.preco)}</span></div>
            <Progress value={Math.min(1, x)} tone={h.estado === "comprado" ? "pos" : "accent"} label={`${moeda(h.symbol)}: ${pct(h.forca)} de ${pct(alta(h.normal), 1, false)} necessários`} />
            <small>{h.estado === "aguardando" ? "Até agora" : "Até as 7h"}: <b>{pct(h.forca, 2)}</b> · precisa passar de {pct(alta(h.normal), 2, false)}</small>
          </div>
        ); })}
      </Card></Section>}

      <PlacarPapel p={p} regra={REGRA_DT} testes={TESTES_DT} />

      <Section title="Operações" count={doc?.ops.length || undefined}>
        <Card flush>{doc?.ops.length ? doc.ops.map((o) => <Linha key={`${o.dia}_${o.symbol}`} o={o} />)
          : <EmptyState title="Nenhuma operação ainda" text="A regra fica fora na maioria dos dias. Quando entrar, a operação aparece aqui sozinha." />}</Card>
      </Section>

      <Fold title="Como a regra funciona">
        <Card><ol className="dt-passos">
          <li><b>O normal:</b> quanto a moeda costuma oscilar por dia, nos últimos 30 dias.</li>
          <li><b>7h:</b> se ela subiu desde as 21h mais que esse normal, compra. Se não, fica fora. Nunca aposta na queda.</li>
          <li><b>21h:</b> sai, ganhando ou perdendo. Não passa para o dia seguinte.</li>
          <li><b>Emergência:</b> se cair 10% depois da compra, sai na hora.</li>
        </ol></Card>
      </Fold>
      <Fold title="O que pesa contra">
        <Card><ul className="dt-passos">
          <li>O ganho dos testes veio de poucos dias muito bons: sem as 5 melhores operações de cada moeda, BTC e SOL ficam perto de zero.</li>
          <li>A regra foi escolhida entre 160 já vendo o período recente. O resultado real tende a ser pior.</li>
          <li>As três moedas costumam dar sinal no mesmo dia e podem perder juntas.</li>
          <li>Numa queda brusca, o stop pode sair abaixo dos 10%.</li>
        </ul></Card>
      </Fold>
      <Note>As operações são refeitas pelos preços de 1 hora da Binance e, depois de fechadas, não mudam mais. O custo é de 0,05% por lado, sem a taxa de financiamento dos contratos. Passado não garante futuro. Não é recomendação de investimento.</Note>
    </div>
  );
}

const Linha = ({ o }: { o: OpDt }) => (
  <div className="dt-op">
    <div><b>{moeda(o.symbol)}</b> <span>{data(o.dia)}</span>{o.motivo === "stop" && <Badge tone="neg">stop</Badge>}</div>
    <b className={cor(o.ret ?? 0)}>{o.ret === null ? "aberta" : pct(o.ret)}</b>
    <small>{fmtPx(o.entrada)} → {o.saida === null ? "sai às 21h" : fmtPx(o.saida)}</small>
    <small>subiu {pct(o.forca)} · normal {pct(alta(o.normal), 1, false)}</small>
  </div>
);

type Placar = { n: number; abertas: number; acerto: number; media: number; pior: number; melhor: number; total: number; queda: number };
// Placar ao lado dos testes: o mesmo para o day trade e para a estrategia de 4 horas
export function PlacarPapel({ p, regra, testes }: { p: Placar; regra: { desde: number; meta: number }; testes: { porMes: number; media: number; acerto: number; pior: number } }) {
  const falta = Math.max(0, regra.meta - p.n);
  return (
    <Section title="Placar" action={<span>desde {data(regra.desde)}</span>}>
      <div className="dv-stats">
        <div><span>Resultado no papel</span><b className={cor(p.total)}>{p.n ? pct(p.total) : "—"}</b><small>capital dividido em 3 moedas</small></div>
        <div><span>Operações</span><b>{p.n} de {regra.meta}</b><small>{p.abertas ? `${p.abertas} aberta${p.abertas > 1 ? "s" : ""} agora` : "nenhuma aberta"}</small></div>
        <div><span>Maior queda</span><b>{p.n ? pct(p.queda) : "—"}</b><small>do ponto mais alto</small></div>
        <div><span>Melhor operação</span><b className={cor(p.melhor)}>{p.n ? pct(p.melhor) : "—"}</b><small>já com 0,05% por lado</small></div>
      </div>
      <Card>
        <Progress value={Math.min(1, p.n / regra.meta)} tone="accent" label={`${p.n} de ${regra.meta} operações`} />
        <p className="dv-obs dt-falta">{falta ? <>Faltam <b>{falta}</b> operações para avaliar. Nos testes, a regra fez cerca de {testes.porMes} por mês, somando as três moedas.</> : <>As {regra.meta} operações estão completas: dá para comparar com os testes. Ainda é uma amostra pequena.</>}</p>
        <table className="dt-tab"><thead><tr><th /><th>No papel</th><th>Nos testes</th></tr></thead><tbody>
          <tr><th>Média por operação</th><td className={cor(p.media)}>{p.n ? pct(p.media, 2) : "—"}</td><td>{pct(testes.media, 2)}</td></tr>
          <tr><th>Acerto</th><td>{p.n ? pct(p.acerto, 0, false) : "—"}</td><td>{pct(testes.acerto, 0, false)}</td></tr>
          <tr><th>Pior operação</th><td>{p.n ? pct(p.pior) : "—"}</td><td>{pct(testes.pior)}</td></tr>
        </tbody></table>
      </Card>
    </Section>
  );
}
