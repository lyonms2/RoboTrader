"use client";
// Dividendos: minha renda (12 meses), quem pagou e de onde vem. Amostra aprovada em 01/12/2026
import { useEffect, useState } from "react";
import { FileUp } from "lucide-react";
import type { ProvDoc } from "@/lib/b3";
import { acharEmpresa, analisar, carregarCvm, type BaseCvm, type Empresa } from "@/lib/empresas";
import type { FinRow } from "@/lib/financeMath";
import { LIMITE_MES, concentracao, maiorMes, minhaRenda, regua, type LinhaRenda } from "@/lib/renda";
import type { FinItem, FinanceDoc } from "@/lib/types";
import { ExtratoInfo } from "./ExtratoB3";
import Note from "./Note";
import { Button, Card, EmptyState, Fold, Section, Sheet, brl, fmt } from "./ui";

const dBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const pct = (v: number, d = 1) => `${fmt(v * 100, d)}%`;
const mesNome = (m: string, longo?: boolean) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: longo ? "long" : "short", timeZone: "UTC" }).replace(".", "");
const TIPO_PG = { dividendo: "Dividendo", jcp: "JCP, já com imposto", rendimento: "Rendimento", reembolso: "Reembolso (ações alugadas)", amortizacao: "Amortização" };

// Selo: so fato do proprio papel (nunca nota nem ranking)
function selo(l: LinhaRenda, e: Empresa | null): { t: string; tom: string } | null {
  if (!l.itens.length) return { t: "não está mais na carteira", tom: "" };
  if (l.fonte === "semdata") return { t: l.preco === null ? "sem cotação" : "falta a data da compra", tom: "warn" };
  if (l.rt?.fora) return { t: "fora do padrão", tom: "warn" };
  if (l.meses >= 11 && l.tipo === "fii") return { t: "todo mês", tom: "pos" };
  const a = e ? analisar(e) : null;
  if (a?.ultimo && (a.semLucro || a.maisQueLucro)) return { t: a.semLucro ? `pagou sem lucro em ${a.ultimo.ano}` : `pagou mais que o lucro em ${a.ultimo.ano}`, tom: "warn" };
  if (a && a.nAnos >= 5) return { t: `pagou em ${a.nPagos} de ${a.nAnos} anos`, tom: a.nPagos === a.nAnos ? "pos" : "" };
  return null;
}
const Selo = ({ l, e }: { l: LinhaRenda; e: Empresa | null }) => { const s = selo(l, e); return s ? <span className={`dv-selo ${s.tom}`}>{s.t}</span> : null; };

export default function Dividendos({ rows, fin, dados, items, gasto, onImportar, onEdit }: {
  rows: FinRow[]; fin: FinanceDoc | null; dados: ProvDoc | null; items: FinItem[]; gasto: number | null; onImportar: () => void; onEdit: (id: string) => void;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const [por, setPor] = useState<"empresa" | "setor" | "tipo">("empresa");
  const [cvm, setCvm] = useState<BaseCvm | null>(null);
  useEffect(() => { let vivo = true; void carregarCvm().then((b) => { if (vivo) setCvm(b); }); return () => { vivo = false; }; }, []);
  const emprDe = (tk: string) => acharEmpresa(cvm, tk);
  const [aberta, setAberta] = useState<string | null>(null);
  const r = minhaRenda(rows, fin, dados, gasto);
  const imp = <Button size="sm" icon={<FileUp size={15} aria-hidden="true" />} onClick={onImportar}>Importar extrato</Button>;
  if (!r.linhas.length) return (
    <Section title="Dividendos" id="dividendos" action={imp}>
      <Card><EmptyState title="Nenhuma ação ou FII" text="Cadastre à mão ou importe o extrato da B3: o site mostra quanto caiu, mês a mês." /></Card>
    </Section>
  );
  const i = sel ?? Math.max(0, r.meses.map((m) => m.v !== 0).lastIndexOf(true)); // abre no ultimo mes com pagamento
  const max = Math.max(...r.meses.map((m) => m.v), 0);
  const conc = concentracao(r.linhas, por, (tk) => emprDe(tk)?.s ?? null);
  const emp = concentracao(r.linhas, "empresa");
  const pago = r.linhas.filter((l) => l.total !== 0 || l.fonte !== "extrato" || l.itens.length);
  const l = r.linhas.find((x) => x.tk === aberta);
  const inteiro = Math.trunc(r.total), cent = fmt(Math.abs(r.total - inteiro)).slice(1);
  const temReal = r.linhas.some((x) => x.fonte === "extrato");
  const fontes = [...new Set(r.linhas.map((x) => fin?.quotes?.[x.tk]).filter(Boolean).map((q) => q!.src ?? "Yahoo Finance"))].join(", ");
  return (
    <Section title="Dividendos" id="dividendos" action={imp}>
      <ExtratoInfo dados={dados} items={items} />
      <div className="dv-hero">
        <span>{r.est > 0 && !r.real ? "Recebido em 12 meses (estimado)" : "Recebido em 12 meses"}</span>
        <b>R$&nbsp;{inteiro.toLocaleString("pt-BR")}<small>{cent}</small></b>
        <p>média de {brl(r.porMes)} por mês{r.cobre !== null ? ` · cobre ${pct(r.cobre)} do seu gasto` : ""}</p>
        {r.real > 0 && r.est > 0 && <p>{brl(r.real)} pelo extrato da B3 e {brl(r.est)} estimados</p>}
      </div>
      <div className="dv-stats">
        <div><span>Sobre o que pagou</span><b>{r.sobreCusto ? pct(r.sobreCusto.pct) : "-"}</b><small>{r.sobreCusto ? `de ${brl(r.sobreCusto.base)}` : "informe os preços médios"}</small></div>
        <div><span>Sobre o preço de hoje</span><b>{r.sobrePreco ? pct(r.sobrePreco.pct) : "-"}</b><small>{r.sobrePreco ? `de ${brl(r.sobrePreco.base)}` : "atualize as cotações"}</small></div>
        <div><span>Ritmo normal</span><b>{brl(r.normal / 12)}</b><small>por mês, estimado</small></div>
        <div><span>Maior pagador</span><b>{emp.length ? pct(emp[0].p, 0) : "-"}</b><small>{emp.length ? emp[0].nome : "nada em 12 meses"}</small></div>
      </div>
      {r.novos && <p className="dv-obs">Há papel com menos de 12 meses na carteira: para ele, o recebido ainda não é de um ano inteiro.</p>}
      {r.atraso !== null && <p className="fi-info">O último movimento importado tem {r.atraso} dias. Baixe o extrato de novo para incluir o que caiu depois.</p>}
      {r.faltaInicio && <p className="fi-info">O extrato começa em {dBR(dados!.de!)} e não cobre os 12 meses inteiros. Importe os meses anteriores para completar.</p>}
      {r.semData.length > 0 && <p className="dv-obs">Fora da conta, por falta da data da compra ou da cotação: <b>{r.semData.map((x) => x.tk).join(", ")}</b>. Informe no cadastro ou importe o extrato.</p>}

      <div className="dv-cols">
        <Card>
          <div className="dv-h"><h3>Mês a mês</h3><span>{mesNome(r.meses[i].m, true)} de {r.meses[i].m.slice(0, 4)}: {brl(r.meses[i].v)}</span></div>
          <div className="dv-bars" style={{ "--cols": r.meses.length } as React.CSSProperties}>
            {r.meses.map((m, k) => (
              <button key={m.m} type="button" aria-label={`${mesNome(m.m, true)} de ${m.m.slice(0, 4)}: ${brl(m.v)}`} aria-pressed={k === i} onClick={() => setSel(k)}>
                <span><i style={{ height: max > 0 && m.v > 0 ? `${Math.max(2, (m.v / max) * 100)}%` : 0 }} /></span>{mesNome(m.m)[0]}
              </button>
            ))}
          </div>
          <p className="dv-obs">{temReal && !r.est ? "Só o que caiu de verdade, pelo seu extrato da B3." : temReal ? "Pelo extrato, o dia em que caiu. Sem extrato, estimativa pela data ex." : "Estimativa pela data ex, com a quantidade de hoje."} Nada antes da compra entra na conta.</p>
        </Card>
        <Card>
          <div className="dv-h"><h3>De onde vem a renda</h3></div>
          <div className="dv-abas" role="group" aria-label="Ver por">
            {(["empresa", "setor", "tipo"] as const).map((x) => <button key={x} type="button" aria-pressed={por === x} onClick={() => setPor(x)}>{x === "empresa" ? "Empresa" : x === "setor" ? "Setor" : "Tipo"}</button>)}
          </div>
          {conc.length ? <div className="dv-conc">{conc.slice(0, 8).map((c) => (
            <div key={c.k}><span>{c.nome}</span><b>{pct(c.p, 0)}</b><i><u style={{ width: `${c.p * 100}%` }} /></i></div>
          ))}</div> : <p className="dv-obs">Nada recebido em 12 meses.</p>}
          {conc.length > 8 && <p className="dv-obs">e mais {conc.length - 8}</p>}
          {conc.length > 0 && <p className="dv-obs">{por === "empresa" ? `${conc[0].nome}: ${pct(conc[0].p, 0)} da sua renda de dividendos. Ações da mesma empresa contam juntas.` : por === "setor" ? `${conc[0].nome}: ${pct(conc[0].p, 0)} da sua renda de dividendos. Setor pelo cadastro da CVM.` : "Ações e fundos imobiliários contam juntos no total."}</p>}
        </Card>
      </div>

      <div className="dv-lista">
        <div className="dv-cab" aria-hidden="true"><span>Papel</span><span>Recebeu</span><span>Sobre o que pagou</span><span>Sobre o preço de hoje</span><span>Situação</span></div>
        {pago.map((x) => (
          <button key={x.tk} type="button" onClick={() => setAberta(x.tk)}>
            <span className="dv-n"><b>{x.tk}</b><small>{[x.nome, x.fonte === "semdata" ? null : `${x.pgtos.length} ${x.pgtos.length === 1 ? "pagamento" : "pagamentos"}`, x.fonte === "estimado" ? "estimado" : null].filter(Boolean).join(" · ")}</small></span>
            <b className="dv-v">{x.fonte === "semdata" ? "-" : brl(x.total)}</b>
            <span className="dv-x">{x.itens.length && x.custo && x.fonte !== "semdata" ? pct(x.total / x.custo) : "-"}</span>
            <span className="dv-x">{x.itens.length && x.valor && x.fonte !== "semdata" ? pct(x.total / x.valor) : "-"}</span>
            <span className="dv-s"><Selo l={x} e={emprDe(x.tk)} /></span>
          </button>
        ))}
      </div>
      <Regua linhas={r.linhas} fin={fin} />
      <Note>
        Com extrato da B3, vale o que caiu na conta, na data em que caiu (JCP já com imposto). Sem extrato, o site estima pela data ex, o primeiro dia em
        que quem compra já não recebe, com a quantidade de hoje. Amortização devolve o seu próprio dinheiro e fica fora{r.amort > 0 ? ` (${brl(r.amort)} em 12 meses)` : ""}.
        &quot;Ritmo normal&quot; usa 12 meses por cota ou, se o ano saiu do padrão (mais de 1,5 vez a mediana dos 3 anteriores), a mediana. É estimativa, não promessa.
        {fontes ? ` Cotações e datas ex: ${fontes}.` : ""}{cvm ? ` Empresas: ${cvm.fonte}, base de ${dBR(cvm.gerado)}, licença ${cvm.licenca}.` : ""} Não é recomendação de investimento.
      </Note>

      <Sheet open={!!l} onClose={() => setAberta(null)} title={l ? l.tk : ""} width={560}>
        {l && <Papel l={l} emp={emprDe(l.tk)} cvm={cvm} onEdit={(id) => { setAberta(null); onEdit(id); }} />}
      </Sheet>
    </Section>
  );
}

function Papel({ l, emp, cvm, onEdit }: { l: LinhaRenda; emp: Empresa | null; cvm: BaseCvm | null; onEdit: (id: string) => void }) {
  const [tudo, setTudo] = useState(false);
  const lista = tudo ? l.todos : l.todos.slice(0, 12);
  const sabe = l.fonte !== "semdata";
  return (
    <div className="dv-papel">
      <p className="dv-obs">{[l.nome, l.itens.length ? `${l.qty.toLocaleString("pt-BR", { maximumFractionDigits: 8 })} ${l.qty === 1 ? "unidade" : "unidades"}` : "não está mais na carteira", l.preco !== null ? brl(l.preco) : null].filter(Boolean).join(" · ")}</p>
      <div className="dv-stats two">
        <div><span>{l.fonte === "estimado" ? "Recebeu em 12 meses (estimado)" : "Recebeu em 12 meses"}</span><b>{sabe ? brl(l.total) : "-"}</b><small>{sabe ? `${l.pgtos.length} ${l.pgtos.length === 1 ? "pagamento" : "pagamentos"}` : "falta a data da compra"}</small></div>
        <div><span>Sobre o que pagou</span><b>{sabe && l.custo ? pct(l.total / l.custo) : "-"}</b><small>{l.custo ? `de ${brl(l.custo)}${l.novo ? " · menos de 1 ano" : ""}` : "sem preço médio"}</small></div>
      </div>
      {l.rt?.fora && <p className="prov-odd small"><b>12 meses fora do padrão.</b> Pagou {brl(l.rt.ano, 4)} por cota, {fmt(l.rt.vezes ?? 0, 1)} vezes a mediana dos 3 anos anteriores ({brl(l.rt.mediana ?? 0, 4)}).
        Um valor assim pode não se repetir.</p>}
      {emp ? <Contas e={emp} cvm={cvm!} /> : l.tipo === "fii" ? <p className="dv-obs">Fundo imobiliário não publica lucro e dívida como as empresas: aqui valem os rendimentos.</p>
        : cvm && l.tipo !== "etf" && l.tipo !== "bdr" ? <p className="dv-obs">Não encontrei esta companhia nos dados da CVM.</p> : null}
      {l.rt && <h3>Por cota</h3>}
      {l.rt && <div className="b3-lista">
        <div><span>Por cota em 12 meses</span><b>{brl(l.rt.ano, 4)}</b></div>
        {l.preco ? <div><span>Sobre o preço de hoje, por cota</span><b>{pct(l.rt.ano / l.preco)}</b></div> : null}
        {l.ultimaEx && <div><span>Última data ex</span><b>{new Date(l.ultimaEx.t).toLocaleDateString("pt-BR")} · {brl(l.ultimaEx.v, 4)}</b></div>}
        {l.itens.length > 0 && <div><span>Ritmo normal por ano, com a quantidade de hoje</span><b>{brl(l.rt.normal * l.qty)}</b></div>}
        {l.amort > 0 && <div><span>Amortização em 12 meses (fora da renda)</span><b>{brl(l.amort)}</b></div>}
      </div>}
      <h3>{l.fonte === "extrato" ? "O que você recebeu" : "Estimativa do que você recebeu"}</h3>
      {l.todos.length ? <div className="b3-lista">{lista.map((p, i) => (
        <div key={i}><span><b className="dv-d">{dBR(p.d)}</b><small>{[p.t ? TIPO_PG[p.t] : "data ex", p.q ? `${p.q.toLocaleString("pt-BR", { maximumFractionDigits: 8 })} unidades` : null].filter(Boolean).join(" · ")}</small></span><b>{brl(p.v)}</b></div>
      ))}</div> : <p className="dv-obs">{sabe ? "Nada em 12 meses." : "Informe a data da compra ou importe o extrato da B3."}</p>}
      {l.todos.length > 12 && <Button variant="link" size="sm" onClick={() => setTudo(!tudo)}>{tudo ? "ver menos" : `ver todos (${l.todos.length})`}</Button>}
      {l.itens.length === 1 && <Button block onClick={() => onEdit(l.itens[0])}>Alterar cadastro</Button>}
    </div>
  );
}

// Dá para contar com ele? e Saúde da empresa: só fatos da CVM, com ano e fonte
const mi = (v: number | null) => (v === null ? "-" : `${v < 0 ? "−" : ""}R$\u00a0${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 })} mi`);
function Contas({ e, cvm }: { e: Empresa; cvm: BaseCvm }) {
  const a = analisar(e);
  const [tudo, setTudo] = useState(false);
  const anos = tudo ? a.anos : a.anos.slice(-5);
  const [sel, setSel] = useState<number | null>(null);
  const u = a.ultimo;
  if (!u) return null;
  const c = anos.find((x) => x.ano === sel) ?? u;
  const max = Math.max(...anos.flatMap((x) => [x.div ?? 0, x.lucro ?? 0]), 0.1);
  const alt = (v: number | null) => (v !== null && v > 0 ? `${Math.max(2, (v / max) * 100)}%` : 0);
  const avisos: string[] = [];
  if (a.semLucro) avisos.push(`Pagou ${mi(u.div)} num ano de prejuízo (${mi(u.lucro)}).`);
  else if (a.maisQueLucro) avisos.push(`Pagou ${mi(u.div)} e lucrou ${mi(u.lucro)}: ${pct(u.parte!, 0)} do lucro.`);
  if (a.fora) avisos.push(`Foi ${fmt(a.vezes!, 1)} vezes a mediana dos 4 anos anteriores (${mi(a.mediana)}).`);
  if (avisos.length) avisos.push("Um valor assim pode não se repetir.");
  if (a.parou) avisos.push(`Não pagou dividendos em ${u.ano}.`);
  return (
    <>
      <h3>Dá para contar com ele?</h3>
      {avisos.length > 0 ? <p className="prov-odd small"><b>{a.parou ? `Sem dividendos em ${u.ano}.` : `${u.ano} saiu do comum.`}</b> {avisos.filter((x) => !(a.parou && x.startsWith("Não pagou"))).join(" ")}</p>
        : <p className="dv-obs">Nenhum sinal fora do comum em {u.ano}. Isso conta o passado, não o próximo pagamento.</p>}
      <div className="b3-lista">
        <div><span>Anos em que pagou</span><b>{a.nAnos ? `${a.nPagos} de ${a.nAnos}` : "sem dado"}</b></div>
        {a.nAnos > 1 && <div><span>Quedas de mais de 30% de um ano para o outro</span><b>{a.quedas}</b></div>}
        {a.parteMediana !== null && <div><span>Parte do lucro paga, mediana de 5 anos</span><b>{pct(a.parteMediana, 0)}</b></div>}
      </div>
      <div className="dv-graf">
        <div className="dv-h"><h4>Dividendos pagos e lucro</h4><span>R$ milhões</span></div>
        <div className="dv-leg"><span><i className="pg" />pago</span><span><i />lucro</span></div>
        <div className="dv-anos" style={{ "--cols": anos.length } as React.CSSProperties}>
          {anos.map((x) => (
            <button key={x.ano} type="button" aria-pressed={x.ano === c.ano} aria-label={`${x.ano}: pagou ${mi(x.div)}, lucro ${mi(x.lucro)}`} onClick={() => setSel(x.ano)}>
              <span><i className="pg" style={{ height: alt(x.div) }} /><i style={{ height: alt(x.lucro) }} /></span>{anos.length > 6 ? `'${String(x.ano).slice(2)}` : x.ano}
            </button>
          ))}
        </div>
        <p className="dv-obs">Em {c.ano}: {c.div === null ? "sem linha de dividendos na demonstração" : `pagou ${mi(c.div)}`} e {c.lucro === null ? "sem lucro informado" : c.lucro < 0 ? `teve prejuízo de ${mi(-c.lucro)}` : `lucrou ${mi(c.lucro)}`}{c.parte !== null ? ` (${pct(c.parte, 0)} do lucro)` : ""}.</p>
        {a.anos.length > 5 && <Button variant="link" size="sm" onClick={() => { setTudo(!tudo); setSel(null); }}>{tudo ? "ver 5 anos" : `ver ${a.anos.length} anos`}</Button>}
      </div>
      <h3>Saúde da empresa</h3>
      <div className="b3-lista">
        <div><span>Lucro de {u.ano}</span><b>{mi(u.lucro)}</b></div>
        {!e.f && <div><span>Caixa das operações</span><b>{mi(u.op)}</b></div>}
        <div><span>{!e.f && u.dl !== null && u.dl < 0 ? "Caixa maior que a dívida em" : "Dívida líquida"}</span><b>{e.f ? "não se aplica" : u.dl === null ? "-" : mi(Math.abs(u.dl))}</b></div>
        <div><span>Setor</span><b className="dv-set">{e.s || "-"}</b></div>
      </div>
      <p className="dv-obs">Fonte: {cvm.fonte}, demonstrações anuais até {u.ano}, base de {dBR(cvm.gerado)} ({cvm.licenca}). Valores da empresa inteira, não por ação. Dividendos são o que saiu do caixa no ano
        {a.consolidado ? " (em algum ano, do consolidado, que pode incluir sócios de controladas)" : ""}; a data pode ser diferente da data ex. {e.f ? "Em banco, seguradora e bolsa, dívida e caixa fazem parte do negócio. " : ""}Dívida líquida: empréstimos e debêntures menos caixa e aplicações. Em holding, o dinheiro que vem das empresas pode ficar fora do caixa das operações.</p>
    </>
  );
}

// Minha regua e Imposto. A regua e a conta da pessoa com a taxa que ela escolheu: sem cor de "bom" ou "ruim", sem preco justo
const TAXAS = [0.06, 0.08, 0.1, 0.12];
function Regua({ linhas, fin }: { linhas: LinhaRenda[]; fin: FinanceDoc | null }) {
  const [taxa, setTaxaS] = useState(() => { try { const v = Number(localStorage.getItem("reguaTaxa")); return TAXAS.includes(v) ? v : 0.08; } catch { return 0.08; } });
  const setTaxa = (v: number) => { setTaxaS(v); try { localStorage.setItem("reguaTaxa", String(v)); } catch { /* sem armazenamento */ } };
  const papeis = linhas.filter((l) => l.itens.length && l.tipo !== "etf" && fin?.quotes?.[l.tk]).map((l) => ({ l, g: regua(fin!.quotes[l.tk].divs, l.preco, taxa) }));
  const im = maiorMes(linhas);
  return (
    <>
      {papeis.length > 0 && <Fold title="Minha régua" meta={`${pct(taxa, 0)} ao ano`}><Card>
        <b className="dv-q">Quero receber por ano, no mínimo</b>
        <div className="dv-abas" role="group" aria-label="Taxa por ano">
          {TAXAS.map((x) => <button key={x} type="button" aria-pressed={taxa === x} onClick={() => setTaxa(x)}>{pct(x, 0)}</button>)}
        </div>
        <div className="dv-reg">{papeis.map(({ l, g }) => (
          <div key={l.tk}>
            <span><b>{l.tk}</b>{g.teto !== null ? <small>mediana {brl(g.mediana!, 2)} por cota</small> : <small>menos de 3 anos com pagamento</small>}</span>
            <span>{g.teto !== null ? <b>até {brl(g.teto)}</b> : <b>-</b>}{g.hoje !== null && l.preco ? <small>hoje {brl(l.preco)} dá {pct(g.hoje)}</small> : null}</span>
          </div>
        ))}</div>
        <p className="dv-obs">É a conta da sua régua: o preço até o qual a mediana por cota dos últimos 5 anos daria {pct(taxa, 0)} ao ano. A mediana deixa de lado um ano fora do padrão.
          O passado não garante o próximo pagamento, e isto não é preço justo nem recomendação.</p>
      </Card></Fold>}
      <Fold title="Imposto" meta={im?.passou ? "passou do limite num mês" : "abaixo do limite"}><Card>
        <div className="b3-lista">
          <div><span>Maior valor de uma empresa num mês, em 12 meses</span><b>{im ? brl(im.v) : "-"}</b></div>
          {im && <div><span>Quando</span><b>{linhas.filter((x) => x.tk.startsWith(im.raiz)).map((x) => x.tk).join(" e ")} · {mesNome(im.mes, true)} de {im.mes.slice(0, 4)}</b></div>}
        </div>
        {im?.passou ? <p className="prov-odd small"><b>Passou de {brl(LIMITE_MES)} num mês.</b> Nesse caso a empresa retém 10% do total pago no mês. Confira no informe de rendimentos.</p>
          : <p className="dv-obs">Dividendos de uma mesma empresa acima de {brl(LIMITE_MES)} no mês têm 10% retidos na fonte, sobre o total. {im ? "Você ficou abaixo disso em todos os meses." : ""}</p>}
        <p className="dv-obs">Lei 15.270/2025, desde janeiro de 2026, para pessoa física. Conta só dividendo de ação; JCP e rendimento de FII têm regras próprias.
          Quem recebe mais de R$ 600 mil por ano entra também no imposto mínimo anual. Para valores grandes, confirme com um contador.</p>
      </Card></Fold>
    </>
  );
}

