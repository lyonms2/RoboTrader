"use client";
// Importar o extrato da B3 (movimentacao e posicao, em Excel): resumo, perguntas, prova das quantidades e desfazer. Amostra aprovada em 01/12/2026.
// O arquivo e lido no navegador; nada e gravado antes do ultimo botao
import { doc, onSnapshot, writeBatch } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { Check, FileUp, TriangleAlert } from "lucide-react";
import { db } from "@/lib/firebaseClient";
import { P } from "@/lib/paths";
import { newId, todayBR } from "@/lib/gastos";
import type { FinItem } from "@/lib/types";
import type { Aba } from "@/lib/xlsx";
import { PROV_VAZIO, aplicarB3, desfazerB3, juntar, lerB3, perguntas, provar, recebidoB3, sugestaoB3, type Leitura, type PergB3, type ProvDoc, type RespB3 } from "@/lib/b3";
import { guardWrite } from "./gastosShared";
import { ask, tell } from "./Dialog";
import { Button, brl, fmt } from "./ui";

const dBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 8 });
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

const DEMO = () => typeof location !== "undefined" && location.pathname === "/demo"; // a demonstracao nao tem banco
// config/proventos: o que veio do extrato. null = ainda carregando
export function useProventos() {
  const [d, setD] = useState<ProvDoc | null>(() => (DEMO() ? PROV_VAZIO : null));
  useEffect(() => {
    try {
      return onSnapshot(doc(db(), P("config/proventos")), (s) => setD({ ...PROV_VAZIO, ...(s.data() as Partial<ProvDoc> | undefined) }), () => setD(DEMO() ? PROV_VAZIO : null));
    } catch { setD(PROV_VAZIO); return undefined; }
  }, []);
  return d;
}
// proventos e carteira juntos: ou grava tudo, ou nada
async function grava(p: ProvDoc, items: FinItem[]) {
  guardWrite();
  const b = writeBatch(db());
  b.set(doc(db(), P("config/proventos")), clean(p));
  b.set(doc(db(), P("config/main")), { finance: clean(items) }, { merge: true });
  return b.commit();
}

// Linha de situacao, com o desfazer
export function ExtratoInfo({ dados, items }: { dados: ProvDoc | null; items: FinItem[] }) {
  const [busy, setBusy] = useState(false);
  if (!dados?.ate) return null;
  const r = recebidoB3(dados, todayBR());
  const run = async () => {
    const u = desfazerB3(dados, items);
    if (!u || !(await ask("Desfazer a última importação do extrato da B3? Os movimentos e as mudanças dela na carteira saem."))) return;
    setBusy(true);
    try {
      await grava(u.doc, u.items);
      if (u.mantidos) void tell(`${u.mantidos} ${u.mantidos === 1 ? "investimento que você alterou depois ficou" : "investimentos que você alterou depois ficaram"} como está.`);
    } catch (e) { await tell(`Não desfez: ${String(e)}`); }
    setBusy(false);
  };
  return (
    <p className="mes-line">Extrato da B3 de {dBR(dados.de ?? dados.ate)} a {dBR(dados.ate)}: {brl(r.total)} em {r.n} {r.n === 1 ? "pagamento" : "pagamentos"} nos últimos 12 meses.
      {dados.ultima && <> <Button variant="link" size="sm" disabled={busy} onClick={() => void run()}>desfazer a importação de {new Date(dados.ultima.at).toLocaleDateString("pt-BR")}</Button></>}</p>
  );
}

export default function ExtratoB3({ dados, items, onDone }: { dados: ProvDoc | null; items: FinItem[]; onDone: (texto?: string) => void }) {
  const [lido, setLido] = useState<Leitura | null>(null);
  const [nomes, setNomes] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [lendo, setLendo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resp, setResp] = useState<Record<string, RespB3>>({});

  const conta = useMemo(() => {
    if (!lido?.temMov || !dados) return null;
    const j = juntar(dados, lido);
    const prova = provar(j.doc, lido.posicao);
    return { ...j, prova, pergs: perguntas(prova, items, j.doc, !!lido.posicao) };
  }, [lido, dados, items]);

  const onFiles = async (fs: File[]) => {
    setErr(""); setLido(null); setResp({}); setNomes(fs.map((f) => f.name)); setLendo(true);
    try {
      const { lerXlsx } = await import("@/lib/xlsx");
      const abas: Aba[] = [];
      for (const f of fs) {
        try { abas.push(...await lerXlsx(await f.arrayBuffer())); }
        catch (e) { throw new Error(`${f.name}: ${String((e as Error).message ?? e)}`); }
      }
      const l = lerB3(abas);
      setLido(l);
      if (!l.temMov) setErr(l.avisos[0] ?? (l.posicao ? "Faltou o extrato de movimentação. Escolha os dois arquivos juntos." : "Não reconheci estas planilhas. Use o extrato de movimentação em Excel, da Área do Investidor da B3."));
    } catch (e) { setErr(`Não consegui ler ${String((e as Error).message ?? e)}`); }
    setLendo(false);
  };

  const importar = async () => {
    if (!lido || !dados || !conta) return;
    const ruins = conta.prova.filter((p) => p.ok === false);
    if (!lido.posicao && !(await ask("Sem o extrato de posição não dá para conferir as quantidades. Importar assim mesmo?"))) return;
    if (ruins.length && !(await ask(`${ruins.length === 1 ? "Um papel não bate" : `${ruins.length} papéis não batem`} com a sua posição na B3 (${ruins.map((p) => p.tk).join(", ")}). Os proventos entram e, nesses papéis, só muda na carteira o que você escolheu. Importar?`))) return;
    const r = aplicarB3(dados, lido, items, conta.pergs, resp, newId);
    const n = Object.values(lido.prov).flat().filter((p) => conta.ks.includes(p.k)).length;
    setBusy(true);
    try {
      await grava(r.doc, r.items);
      onDone(`Extrato importado: ${n} ${n === 1 ? "provento" : "proventos"}, ${r.novos} ${r.novos === 1 ? "papel novo" : "papéis novos"} e ${r.mudou} ${r.mudou === 1 ? "alterado" : "alterados"}. Dá para desfazer.`);
    } catch (e) { setBusy(false); await tell(`Não salvou: ${String(e)}`); }
  };

  const ops = lido ? Object.values(lido.ops).flat() : [];
  const prov = lido ? Object.values(lido.prov).flat() : [];
  const linhas: [string, number][] = [
    ["Compras e vendas", ops.filter((o) => o.t === "compra" || o.t === "venda").length],
    ["Dividendos e JCP", prov.filter((p) => p.t === "dividendo" || p.t === "jcp").length],
    ["Rendimentos e reembolsos", prov.filter((p) => p.t === "rendimento" || p.t === "reembolso").length],
    ["Amortizações (devolvem o seu dinheiro)", prov.filter((p) => p.t === "amortizacao").length],
    ["Desdobramentos, bonificações e outros", ops.filter((o) => o.t !== "compra" && o.t !== "venda").length],
  ];
  const fora = Object.entries(lido?.fora ?? {});
  const incompletos = conta?.prova.filter((p) => p.pos.faltaHist) ?? [];
  const ruins = conta?.prova.filter((p) => p.ok === false) ?? [];
  return (
    <div className="fi b3">
      <div className="b3-como"><b>Na Área do Investidor da B3, em Extratos, baixe em Excel:</b>
        <ol><li>Movimentação, do período que quiser (para o preço médio sair certo, desde a primeira compra)</li><li>Posição de hoje, para conferir as quantidades</li></ol></div>
      <label className="fi-drop">
        <FileUp size={26} aria-hidden="true" />
        <b>{nomes.length ? nomes.join(", ") : "Escolha os arquivos juntos"}</b>
        <span>Lidos aqui no seu aparelho. O arquivo não é enviado; só os movimentos que você importar ficam na sua conta.</span>
        <span className="ui-btn primary">{lendo ? "Lendo..." : nomes.length ? "Trocar arquivos" : "Escolher arquivos"}</span>
        <input type="file" multiple accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void onFiles(f); }} />
      </label>
      {!dados && <p className="fi-err">Não consegui carregar o que já foi importado. Confira a internet e abra de novo.</p>}
      {err && <p className="fi-err">{err}</p>}
      {lido?.temMov && conta && <>
        {lido.avisos.map((a) => <p key={a} className="fi-info">{a}</p>)}
        <section>
          <p className="pl-note">{lido.linhas} {lido.linhas === 1 ? "linha lida" : "linhas lidas"}{lido.de ? ` · de ${dBR(lido.de)} a ${dBR(lido.ate)}` : ""}</p>
          <div className="b3-lista">{linhas.filter(([, n]) => n > 0).map(([t, n]) => <div key={t}><span>{t}</span><b>{n}</b></div>)}
            {prov.length > 0 && <div><span>Total de proventos no arquivo</span><b>{brl(prov.filter((p) => p.t !== "amortizacao").reduce((s, p) => s + p.v, 0))}</b></div>}</div>
          {conta.repetidas > 0 && <p className="pl-note">{conta.repetidas} {conta.repetidas === 1 ? "linha já tinha sido importada e não entra" : "linhas já tinham sido importadas e não entram"} de novo.</p>}
          {fora.length > 0 && <p className="pl-note">Ficam de fora: {fora.map(([t, n]) => `${t} (${n})`).join(", ")}.</p>}
        </section>
        <p className="fi-info">Leitura em teste: a B3 não publica o formato destes arquivos. Confira os números antes de importar. O JCP entra com o valor que caiu, já com imposto. O preço médio do extrato não inclui corretagem e taxas, e bonificação entra com custo zero.</p>
        {lido.naoEntendidas.length > 0 && <div className="fi-falta"><b>{lido.naoEntendidas.length} {lido.naoEntendidas.length === 1 ? "linha que não entendi, fica de fora" : "linhas que não entendi, ficam de fora"}</b>
          <ul className="b3-nao">{lido.naoEntendidas.slice(0, 12).map((x, i) => <li key={i}>{/^\d{4}/.test(x.d) ? dBR(x.d) : x.d} · {x.prod} · {x.mov}</li>)}</ul>
          {lido.naoEntendidas.length > 12 && <span className="pl-note">e mais {lido.naoEntendidas.length - 12}</span>}</div>}
        {incompletos.length > 0 && <p className="fi-aviso"><TriangleAlert size={18} aria-hidden="true" /> <span><b>Falta o começo da história:</b> {incompletos.map((p) => p.tk).join(", ")}. Inclua os períodos anteriores para o preço médio sair certo. Os proventos entram do mesmo jeito.</span></p>}
        {conta.pergs.length > 0 && <section className="fi-perg">
          <div className="fi-h"><div><h3>Na sua carteira</h3><p>A resposta mais provável já vem marcada. Nada é gravado antes de você confirmar.</p></div></div>
          {conta.pergs.map((p) => <Item key={p.tk} p={p} r={resp[p.tk] ?? sugestaoB3(p)} onR={(r) => setResp({ ...resp, [p.tk]: r })} />)}
        </section>}
        <div className={lido.posicao && !ruins.length ? "fi-prova ok" : "fi-prova"} aria-live="polite">
          {conta.prova.map((p) => <div key={p.tk}><span>{p.tk}</span><b>{qtd(p.calc)}{p.b3 !== null ? `${p.ok ? " = " : " ≠ "}${qtd(p.b3)}` : ""}</b></div>)}
          {!conta.prova.length && <div><span>Nenhum papel na carteira depois deste extrato</span></div>}
          {!lido.posicao ? <b className="fi-no"><TriangleAlert size={18} aria-hidden="true" /> Escolha também o extrato de posição para conferir</b>
            : ruins.length ? <b className="fi-no"><TriangleAlert size={18} aria-hidden="true" /> {ruins.length === 1 ? "Um papel não bate" : `${ruins.length} papéis não batem`} com a sua posição na B3</b>
            : <b className="fi-ok"><Check size={18} aria-hidden="true" /> As quantidades batem com a sua posição na B3</b>}
        </div>
        <Button variant="primary" block disabled={busy || (!conta.ks.length && !conta.pergs.length)} onClick={() => void importar()}>{busy ? "Gravando..." : conta.ks.length || conta.pergs.length ? "Importar" : "Nada novo neste arquivo"}</Button>
        <p className="pl-note fi-c">Dá para desfazer depois.</p>
      </>}
    </div>
  );
}

function Item({ p, r, onR }: { p: PergB3; r: RespB3; onR: (r: RespB3) => void }) {
  const diaDe = (t?: number) => (t ? new Date(t).toLocaleDateString("pt-BR") : null);
  const desc = (q: number, avg?: number | null, since?: string | null) => [`${qtd(q)} ${q === 1 ? "unidade" : "unidades"}`, avg ? `preço médio R$ ${fmt(avg)}` : "sem preço médio", since ? `desde ${since}` : null].filter(Boolean).join(" · ");
  const titulo = { nova: "Não está na sua carteira", muda: "Diferente do que você cadastrou", zerou: "Vendida por inteiro, pelo extrato", varias: "Cadastrada mais de uma vez" }[p.kind];
  const ops: [RespB3, string][] = p.kind === "nova" ? [["b3", "Incluir"], ["meu", "Não incluir"]] : p.kind === "zerou" ? [["b3", "Tirar da carteira"], ["meu", "Manter"]] : [["b3", p.certo ? "Usar o extrato" : `Usar ${qtd(p.q)}`], ["meu", "Manter o meu"]];
  return (
    <article className="fi-q">
      <small className="fi-k">{titulo}</small>
      <div className="fi-l"><span><small>{p.kind === "zerou" ? "No extrato" : p.certo ? "Pelo extrato" : "Pela sua posição na B3"}</small><b>{p.tk}</b></span></div>
      <p className="b3-d">{p.kind === "zerou" ? "nenhuma unidade" : desc(p.q, p.avg, p.since ? dBR(p.since) : null)}</p>
      {p.item && <><div className="fi-l sep"><span><small>Você cadastrou</small></span></div><p className="b3-d">{desc(p.item.qty ?? 0, p.item.avg, diaDe(p.item.since))}</p></>}
      {!p.certo && p.kind !== "zerou" && <p className="pl-note">A história deste papel não fecha no extrato: o preço médio e a data não mudam.</p>}
      {p.kind === "varias" ? <p className="pl-note">Como há mais de um cadastro, o site não mexe. Acerte à mão se precisar.</p>
        : <div className="fi-ops" role="group" aria-label={`Resposta para ${p.tk}`}>{ops.map(([v, t]) => <button key={v} type="button" aria-pressed={r === v} onClick={() => onR(v)}>{t}</button>)}</div>}
    </article>
  );
}
