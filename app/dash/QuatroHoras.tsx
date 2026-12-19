"use client";
// Estrategia de 4 horas no papel: onde cada moeda esta, o placar e as operacoes. So o dono ve; nada e comprado
import { Badge, Card, EmptyState, Fold, Section } from "../ui";
import { placar4h, REGRA_4H, TESTES_4H, type Agora4h, type Op4h, type QuatroDoc } from "@/lib/quatro";
import Note from "../Note";
import { cor, moeda, pct, PlacarPapel } from "./DayTrade";
import { ago, fmtPx } from "./util";

const quando = (t: number) => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).replace(", ", " às ");

export default function QuatroHoras({ doc }: { doc: QuatroDoc | null }) {
  const p = placar4h(doc?.ops ?? []);
  const agora = doc?.agora ?? [];
  const abertas = (doc?.ops ?? []).filter((o) => o.ret === null);
  return (
    <div className="pat-part dt">
      <div className="dv-hero">
        <span>Teste no papel, sem dinheiro</span>
        <b>{!agora.length ? "Sem leitura ainda" : abertas.length ? `Comprado em ${abertas.map((o) => moeda(o.symbol)).join(", ").replace(/, ([^,]*)$/, " e $1")}` : "Fora das três moedas"}</b>
        <p>{agora.length ? "Compra quando o preço rompe para cima numa tendência de alta. Sai quando perde a média de 5 dias." : "Toque em “Atualizar”, no topo, para calcular."}{doc ? ` Atualizado ${ago(doc.at)}.` : ""}</p>
      </div>

      {agora.length > 0 && <Section title="Agora" action={<span>vela das {quando(Math.max(...agora.map((a) => a.t))).slice(-5)}</span>}><Card>
        {agora.map((a) => <Moeda key={a.symbol} a={a} op={abertas.find((o) => o.symbol === a.symbol)} />)}
      </Card></Section>}

      <PlacarPapel p={p} regra={REGRA_4H} testes={TESTES_4H} />

      <Section title="Operações" count={doc?.ops.length || undefined}>
        <Card flush>{doc?.ops.length ? doc.ops.map((o) => <Linha key={`${o.t}_${o.symbol}`} o={o} preco={agora.find((a) => a.symbol === o.symbol)?.preco} />)
          : <EmptyState title="Nenhuma operação ainda" text="Quando a regra comprar no papel, a operação aparece aqui sozinha." />}</Card>
      </Section>

      <Fold title="Como a regra funciona">
        <Card><ol className="dt-passos">
          <li><b>Quando decide:</b> no fechamento de cada vela de 4 horas, às 1h, 5h, 9h, 13h, 17h e 21h.</li>
          <li><b>Compra:</b> se fechou bem acima da média de 5 dias (1 desvio) e também acima da média de 50 dias. Nunca aposta na queda.</li>
          <li><b>Saída:</b> se uma vela fechou abaixo da média de 5 dias, ganhando ou perdendo.</li>
          <li><b>Tamanho:</b> um terço do capital por moeda, e menos quando ela está muito agitada.</li>
        </ol></Card>
      </Fold>
      <Fold title="O que pesa contra">
        <Card><ul className="dt-passos">
          <li>Erra cerca de 2 em cada 3 operações: são muitas perdas pequenas e poucos ganhos grandes.</li>
          <li>Sem as 5 melhores operações de cada moeda, a média dos testes fica negativa.</li>
          <li>Com 4 horas de atraso para entrar e sair, a maior queda dos testes foi de 16% para 24%.</li>
          <li>Não há stop fixo: numa queda brusca, a saída só vem no fechamento da vela.</li>
        </ul></Card>
      </Fold>
      <Note>Nos testes, de 07/2024 a 12/2026, rendeu 24% ao ano, com queda de 16%; mudando o horário das velas, de 14% a 23%. As operações são refeitas pelos preços de 4 horas da Binance e, depois de fechadas, não mudam mais. O custo é de 0,05% por lado, sem a taxa de financiamento dos contratos. Passado não garante futuro. Não é recomendação de investimento.</Note>
    </div>
  );
}

function Moeda({ a, op }: { a: Agora4h; op?: Op4h }) {
  const alvo = Math.max(a.gatilho, a.longa);
  return (
    <div className="dt-hoje">
      <div><b>{moeda(a.symbol)}</b><Badge tone={op ? "pos" : "neutral"}>{op ? "comprado no papel" : "fora"}</Badge><span className="dt-dir">{fmtPx(a.preco)}</span></div>
      {op ? <small>Está em <b className={cor(a.preco / op.entrada - 1)}>{pct(a.preco / op.entrada - 1)}</b> · sai se a vela fechar abaixo de {fmtPx(a.media)}</small>
        : a.estado === "comprado" ? <small>A regra já estava comprada antes do teste; espera a próxima entrada.</small>
        : <small>Compra se a vela fechar acima de <b>{fmtPx(alvo)}</b> ({pct(alvo / a.preco - 1)})</small>}
    </div>
  );
}

const Linha = ({ o, preco }: { o: Op4h; preco?: number }) => {
  const r = o.ret ?? (preco ? preco / o.entrada - 1 : 0), h = ((o.fim ?? Date.now()) - o.t) / 3_600_000;
  return (
    <div className="dt-op">
      <div><b>{moeda(o.symbol)}</b> <span>{quando(o.t)}</span>{o.ret === null && <Badge tone="info">aberta</Badge>}</div>
      <b className={cor(r)}>{pct(r)}</b>
      <small>{fmtPx(o.entrada)} → {o.saida === null ? "em aberto" : fmtPx(o.saida)}</small>
      <small>{h < 48 ? `${Math.max(0, Math.round(h))} h` : `${Math.round(h / 24)} dias`} · tamanho {pct(o.mao, 0, false)}</small>
    </div>
  );
};
