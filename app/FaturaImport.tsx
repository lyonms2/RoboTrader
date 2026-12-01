"use client";
// Importar a fatura do cartao: arquivo e cabecalho, perguntas do que coincide, novas e prova da soma. Amostra aprovada em 01/12/2026.
// O arquivo e lido no navegador; nada e gravado antes do ultimo botao
import { useMemo, useState } from "react";
import { Check, FileUp, TriangleAlert } from "lucide-react";
import { catLabel, decode, descKey, faturaMonth, guessBank, monthLabel, monthOf, newId, ofxBalance, parseCSV, parseOFX, plain, todayBR, addMonths,
  type GastosSetup, type MonthDoc, type Raw } from "@/lib/gastos";
import { analisar, aplicar, fechamentoErrado, linhasDe, mesFatura, parcela, prova, sinalTrocado, sugestao, totalNoSite, type Fatura, type Linha, type Nova, type Pergunta, type Resposta } from "@/lib/fatura";
import { lerTexto, linhasDoPdf, relato } from "@/lib/faturaTexto";
import { saveBatch } from "./gastosShared";
import { CatSelect } from "./GastosCard";
import { ask, tell } from "./Dialog";
import { Button, brl, fmt } from "./ui";

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const numero = (s: string) => {
  let t = s.replace(/[\sR$]/g, "").replace("−", "-");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return t !== "" && Number.isFinite(Number(t)) ? Math.round(Number(t) * 100) / 100 : null;
};
const mesNome = (m: string) => monthLabel(m, true).split(" de ")[0].toLowerCase();
const vazia: Fatura = { linhas: [], total: null, venc: null, banco: null, duvidas: [] };

export default function FaturaImport({ months, setup, cardId, inicial, onDone }: {
  months: Record<string, MonthDoc>; setup: GastosSetup; cardId?: string;
  inicial?: { nome: string; raw: Raw[]; banco: string | null }; // arquivo escolhido no extrato que era uma fatura
  onDone: (r?: { card: string; fm: string; texto: string }) => void;
}) {
  const cards = setup.cards;
  const [card, setCard] = useState(cardId ?? cards[0]?.id ?? "");
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [raw, setRaw] = useState<Raw[]>(inicial?.raw ?? []);
  const [inv, setInv] = useState(inicial ? sinalTrocado(inicial.raw) : false);
  const [fat, setFat] = useState<Fatura>({ ...vazia, banco: inicial?.banco ?? null });
  const [extra, setExtra] = useState<Linha[]>([]); // linhas digitadas
  const [texto, setTexto] = useState<string[]>([]); // linhas lidas do PDF ou coladas (para o relato do erro)
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null); // PDF esperando a senha
  const [senha, setSenha] = useState("");
  const [senhaErr, setSenhaErr] = useState(false);
  const [colar, setColar] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const [usadas, setUsadas] = useState<string[]>([]); // duvidas ja resolvidas
  const [copiou, setCopiou] = useState(false);
  const [fmSel, setFm] = useState<string | null>(null);
  const [totalTxt, setTotalTxt] = useState("");
  const [err, setErr] = useState("");
  const [step, setStep] = useState(1);
  const [resp, setResp] = useState<Record<string, Resposta>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [cats, setCats] = useState<Record<string, string>>({});
  const [pagOn, setPagOn] = useState(false);
  const [ajuste, setAjuste] = useState(false);
  const [busy, setBusy] = useState(false);

  const c = cards.find((x) => x.id === card) ?? cards[0];
  const linhas = useMemo(() => {
    const base = fat.linhas.length ? fat.linhas : linhasDe(inv ? raw.map((r) => ({ ...r, amount: -r.amount })) : raw);
    return [...base, ...extra.map((l, i) => ({ ...l, n: base.length + i }))];
  }, [fat, raw, inv, extra]);
  const fm = fmSel ?? (c ? mesFatura(c, { linhas, venc: fat.venc }) ?? faturaMonth(c, todayBR()) : monthOf(todayBR()));
  const a = useMemo(() => (c && linhas.length ? analisar(c, fm, linhas, months, setup) : null), [c, fm, linhas, months, setup]);
  const total = numero(totalTxt);
  const pr = prova(linhas, total);
  const extOf = (n: Nova) => n.ext;
  const novas = a?.novas ?? [];
  const tirado = Math.round(novas.filter((n) => off[extOf(n)]).reduce((t, n) => t + (n.linha.tipo === "credito" ? -n.linha.v : n.linha.v), 0) * 100) / 100;
  const somaFinal = Math.round((pr.soma - tirado) * 100) / 100;
  const dif = total === null ? null : Math.round((total - somaFinal) * 100) / 100;
  const bate = dif !== null && Math.abs(dif) < 0.005;
  const faltam = (a?.perguntas ?? []).filter((p) => !resp[p.id]);
  const fecha = c && linhas.length ? fechamentoErrado(c, fm, linhas) : null;

  const limpa = () => { setResp({}); setOff({}); setCats({}); setExtra([]); setAjuste(false); setPagOn(false); setFm(null); setFat(vazia); setTexto([]); setUsadas([]); setCopiou(false); };
  const escolheCartao = (banco: string | null) => {
    const hit = banco && cards.find((x) => plain(x.name).includes(plain(banco)) || plain(banco).includes(plain(x.name)));
    if (hit && !cardId) setCard(hit.id);
  };
  // PDF ou texto colado: leitor generico
  const leTexto = (linhas: string[], arquivo: string) => {
    const f = lerTexto(linhas, arquivo);
    setTexto(linhas);
    if (!f.linhas.length && !f.duvidas.length) return setErr("Não achei lançamentos neste texto. Se puder, use o OFX ou o CSV da fatura.");
    setInv(false); setRaw([]); setFat(f);
    setTotalTxt(f.total !== null ? fmt(f.total) : "");
    escolheCartao(f.banco);
  };
  const lePdf = async (buf: ArrayBuffer, arquivo: string, s?: string) => {
    setLendo(true); setErr("");
    try {
      const { lerPdf, PdfSenha } = await import("./pdfText");
      try {
        const ws = await lerPdf(buf, s);
        setPdf(null); setSenha(""); setSenhaErr(false);
        if (ws.length < 20) setErr("Este PDF é uma imagem (escaneado): não dá para ler o texto. Use o OFX ou o CSV, ou cole o texto da fatura.");
        else leTexto(linhasDoPdf(ws), arquivo);
      } catch (e) {
        if (!(e instanceof PdfSenha)) throw e;
        setPdf(buf); setSenhaErr(!!s); setSenha("");
      }
    } catch (e) { setErr(`Não consegui abrir o PDF: ${String((e as Error).message ?? e)}`); }
    setLendo(false);
  };
  const onFile = async (f: File) => {
    setErr(""); limpa(); setNome(f.name); setRaw([]); setTotalTxt(""); setPdf(null); setColar(null);
    try {
      if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") return await lePdf(await f.arrayBuffer(), f.name);
      const text = decode(await f.arrayBuffer());
      const banco = guessBank(text, f.name);
      const ofx = /<OFX>|OFXHEADER/i.test(text);
      const r = ofx ? { rows: parseOFX(text), error: undefined } : parseCSV(text);
      if (r.error || !r.rows.length) return setErr(r.error ? `Não consegui ler: ${r.error}.` : "Nenhum lançamento encontrado no arquivo.");
      const troca = sinalTrocado(r.rows);
      setInv(troca); setRaw(r.rows); setFat({ ...vazia, banco });
      escolheCartao(banco);
      // saldo do OFX so serve de total quando bate com a soma (pode ser o saldo do dia, e nao o da fatura)
      const b = ofx ? ofxBalance(text) : null;
      const soma = prova(linhasDe(troca ? r.rows.map((x) => ({ ...x, amount: -x.amount })) : r.rows), null).soma;
      if (b && Math.abs(Math.abs(b.v) - soma) < 0.005) setTotalTxt(fmt(soma));
    } catch (e) { setErr(`Não consegui abrir o arquivo: ${String(e)}`); }
  };

  const importar = async () => {
    if (!c || !a) return;
    const aj = ajuste && dif !== null ? dif : 0;
    if (total === null && !(await ask(`Sem o total do banco não dá para conferir a soma (${brl(somaFinal)}). Importar assim mesmo?`))) return;
    if (dif !== null && !bate && !ajuste && !(await ask(`A soma (${brl(somaFinal)}) está ${brl(Math.abs(dif))} ${dif > 0 ? "abaixo" : "acima"} do total do banco (${brl(total!)}). Importar com essa diferença?`))) return;
    const g = aplicar(c, fm, a, resp, months, { novas: novas.map((n) => ({ nova: n, on: !off[extOf(n)], cat: cats[extOf(n)] ?? n.cat })), pagamentos: pagOn ? a.pagamentos : [], ajuste: aj, newId, setup });
    const c2 = g.subs ? { ...c, subs: g.subs } : c;
    const noSite = totalNoSite(c2, fm, g.months);
    if (total !== null && Math.abs(noSite - total) >= 0.005 && (bate || ajuste)
      && !(await ask(`As linhas batem com o banco, mas no site a fatura ficaria em ${brl(noSite)} e o banco cobra ${brl(total)}. Costuma ser uma parcela prevista que não veio, ou algo que você escolheu manter. Importar assim mesmo?`))) return;
    // categorias trocadas aqui valem para as proximas importacoes
    const rules = { ...setup.rules };
    for (const n of novas) if (cats[extOf(n)] && !off[extOf(n)] && descKey(n.linha.desc)) rules[descKey(n.linha.desc)] = cats[extOf(n)];
    setBusy(true);
    try {
      await saveBatch(Object.fromEntries(g.mudou.map((m) => [m, g.months[m].items])),
        { rules, fatImports: { ...(setup.fatImports ?? {}), [c.id]: g.desfazer }, ...(g.subs ? { cards: cards.map((x) => (x.id === c.id ? c2 : x)) } : {}) }, ["rules", "fatImports", "cards"]);
      onDone({ card: c.id, fm, texto: `Fatura de ${mesNome(fm)} importada: ${g.novas} ${g.novas === 1 ? "nova" : "novas"}, ${g.ligadas} ${g.ligadas === 1 ? "ligada" : "ligadas"}, total ${brl(noSite)}.` });
    } catch (e) { setBusy(false); await tell(`Não salvou: ${String(e)}`); }
  };

  if (!cards.length) return <p className="muted small">Cadastre o cartão primeiro, em Patrimônio &gt; Cartões.</p>;
  const q = a?.perguntas ?? [];
  return (
    <div className="fi" data-step={step}>
      <div className="fi-arq">
        <label className="fi-drop">
          <FileUp size={26} aria-hidden="true" />
          <b>PDF, OFX ou CSV da fatura</b>
          <span>O arquivo é lido aqui no seu aparelho. Nada é enviado.</span>
          <span className="ui-btn primary">{lendo ? "Lendo..." : nome ? "Trocar arquivo" : "Escolher arquivo"}</span>
          <input type="file" accept=".pdf,.ofx,.csv,.txt,.qfx,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onFile(f); }} />
        </label>
        {colar === null ? <Button variant="link" size="sm" className="fi-colar" onClick={() => setColar("")}>ou colar o texto da fatura</Button> : (
          <div className="fi-cola">
            <label>Texto da fatura<textarea value={colar} rows={6} placeholder="No PDF ou no app do banco: selecione tudo, copie e cole aqui" onChange={(e) => setColar(e.target.value)} /></label>
            <div className="fi-nav"><Button onClick={() => setColar(null)}>Cancelar</Button><Button variant="primary" disabled={!colar.trim()} onClick={() => { setErr(""); limpa(); setNome("texto colado"); leTexto(colar.split(/\r?\n/), ""); setColar(null); }}>Ler o texto</Button></div>
          </div>
        )}
        {pdf && (
          <form className="fi-cola" onSubmit={(e) => { e.preventDefault(); if (senha) void lePdf(pdf, nome, senha); }}>
            <label>{senhaErr ? "Senha errada. Tente de novo:" : "Este PDF tem senha (muitos bancos usam o começo do CPF)"}<input type="password" value={senha} autoComplete="off" onChange={(e) => setSenha(e.target.value)} autoFocus /></label>
            <Button type="submit" variant="primary" disabled={!senha || lendo}>{lendo ? "Abrindo..." : "Abrir"}</Button>
            <p className="pl-note">A senha só é usada aqui no aparelho e não fica guardada.</p>
          </form>
        )}
        {err && <p className="fi-err">{err}</p>}
        {linhas.length > 0 && c && <>
          <div><h3>Confira o cabeçalho</h3><p className="pl-note">{nome} · {linhas.length} {linhas.length === 1 ? "linha lida" : "linhas lidas"}{fat.banco ? ` · ${fat.banco}` : ""}</p></div>
          <div className="fi-form">
            <label>Cartão<select value={c.id} onChange={(e) => { setCard(e.target.value); setResp({}); }}>{cards.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>Fatura de<select value={fm} onChange={(e) => { setFm(e.target.value); setResp({}); }}>{Array.from({ length: 19 }, (_, i) => addMonths(fm, 6 - i)).map((m) => <option key={m} value={m}>{monthLabel(m, true)}</option>)}</select></label>
            <label className="wide">Total que o banco cobra (R$)<input value={totalTxt} inputMode="decimal" placeholder="o total que aparece na fatura" onChange={(e) => setTotalTxt(e.target.value)} /></label>
          </div>
          {texto.length > 0 && <p className="fi-info">Leitura {nome === "texto colado" ? "de texto" : "de PDF"} em teste: cada banco desenha de um jeito. Confira as linhas e a soma antes de importar.</p>}
          <Prova total={total} soma={somaFinal} dif={dif} bate={bate} />
          {raw.length > 0 && <Button variant="link" size="sm" onClick={() => { setInv(!inv); setResp({}); }}>compras e estornos trocados? inverter sinais</Button>}
          {fat.duvidas.filter((x) => !usadas.includes(x)).map((x) => <Duvida key={x} t={x} fm={fm} venc={fat.venc} onLinha={(l) => { setExtra([...extra, l]); setUsadas([...usadas, x]); }} onFora={() => setUsadas([...usadas, x])} />)}
          {dif !== null && !bate && <Faltou dif={dif} onLinha={(l) => setExtra([...extra, l])} ajuste={ajuste} onAjuste={setAjuste} fm={fm} />}
          {texto.length > 0 && !bate && <div><Button variant="link" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(relato(texto, fat)); setCopiou(true); } catch { await tell(relato(texto, fat)); } }}>{copiou ? "relato copiado" : "copiar relato do erro"}</Button><p className="pl-note">Só a forma das linhas, com letras e números trocados: sem valores, nomes nem datas. Envie para o suporte se quiser.</p></div>}
          {fecha && fecha !== c.closeDay && <p className="fi-info">Pelas datas, esta fatura fecha no dia {fecha}, e o cartão está cadastrado com o dia {c.closeDay}. As compras entram na fatura certa; para as próximas, confira o dia em &quot;alterar cartão&quot;.</p>}
          {a && a.ja.length > 0 && <p className="fi-info">{a.ja.length} {a.ja.length === 1 ? "linha já tinha sido importada e fica" : "linhas já tinham sido importadas e ficam"} como está.</p>}
          <Button variant="primary" block className="fi-next" onClick={() => setStep(q.length ? 2 : 3)}>Continuar</Button>
        </>}
      </div>

      {a && linhas.length > 0 && <div className="fi-cols">
        {q.length > 0 && <section className="fi-perg">
          <div className="fi-h"><div><h3>{q.length} {q.length === 1 ? "coisa" : "coisas"} para responder</h3><p>A resposta mais provável já vem marcada. Nada é gravado antes de você confirmar.</p></div>
            {faltam.length > 0 && <Button onClick={() => { setResp({ ...Object.fromEntries(faltam.map((p) => [p.id, sugestao(p, a.parcial)])), ...resp }); setStep(3); }}>Confirmar {faltam.length === 1 ? "a sugestão" : `as ${faltam.length} sugestões`}</Button>}</div>
          {a.parcial && <p className="fi-aviso"><TriangleAlert size={18} aria-hidden="true" /> <span><b>Parece uma fatura parcial ou de outro cartão.</b> Boa parte do que você lançou em {c!.name} ({mesNome(fm)}) não está no arquivo. Confira o cartão e o mês antes; por isso, a resposta marcada é &quot;Manter&quot;.</span></p>}
          {q.map((p) => <Item key={p.id} p={p} sug={sugestao(p, a.parcial)} r={resp[p.id]} onR={(r) => setResp({ ...resp, [p.id]: r })} />)}
          <div className="fi-nav"><Button onClick={() => setStep(1)}>Voltar</Button><Button variant="primary" disabled={faltam.length > 0} onClick={() => setStep(3)}>{faltam.length ? `Faltam ${faltam.length}` : "Continuar"}</Button></div>
        </section>}
        <section className="fi-novas">
          <div className="fi-h"><div><h3>{novas.length} {novas.length === 1 ? "lançamento novo" : "lançamentos novos"}</h3><p>Confira as categorias. Desmarque o que não quiser.</p></div></div>
          {(novas.length > 0 || a.pagamentos.length > 0) && <div className="ui-list">
            {novas.map((n) => (
              <div key={extOf(n)} className={off[extOf(n)] ? "fi-nova off" : "fi-nova"}>
                <label className="fi-ck"><input type="checkbox" checked={!off[extOf(n)]} aria-label={`Importar ${n.linha.desc}`} onChange={(e) => setOff({ ...off, [extOf(n)]: !e.target.checked })} /></label>
                <div className="fi-nt"><b>{n.auto?.desc ?? n.linha.desc}</b><small>{dm(n.linha.d)}{n.linha.parc ? ` · ${n.linha.parc[0]} de ${n.linha.parc[1]}` : ""}{n.linha.tipo === "credito" ? " · estorno" : ""}</small>
                  <CatSelect value={cats[extOf(n)] ?? n.cat} dir="out" onChange={(x) => setCats({ ...cats, [extOf(n)]: x })} /></div>
                <b className={n.linha.tipo === "credito" ? "fi-v pos" : "fi-v"}>{n.linha.tipo === "credito" ? "−" : ""}{brl(n.linha.v)}</b>
              </div>
            ))}
            {a.pagamentos.map((l) => (
              <div key={`p${l.n}`} className={pagOn ? "fi-nova" : "fi-nova off"}>
                <label className="fi-ck"><input type="checkbox" checked={pagOn} aria-label="Importar pagamento recebido" onChange={(e) => setPagOn(e.target.checked)} /></label>
                <div className="fi-nt"><b>{l.desc}</b><small>{dm(l.d)} · pagamento da fatura: já conta pela sua conta do banco</small></div><b className="fi-v">−{brl(l.v)}</b>
              </div>
            ))}
          </div>}
          <Prova total={total} soma={somaFinal} dif={dif} bate={bate} novas={novas.filter((n) => !off[extOf(n)]).length} ligadas={q.filter((p) => "linha" in p && resp[p.id] !== "outra").length} ja={a.ja.length} />
          <div className="fi-nav"><Button onClick={() => setStep(q.length ? 2 : 1)}>Voltar</Button>
            <Button variant="primary" disabled={busy || faltam.length > 0} onClick={() => void importar()}>{busy ? "Gravando..." : faltam.length ? `Responda ${faltam.length}` : "Importar fatura"}</Button></div>
          <p className="pl-note fi-c">Dá para desfazer depois, na própria fatura.</p>
        </section>
      </div>}
    </div>
  );
}

function Prova({ total, soma, dif, bate, novas, ligadas, ja }: { total: number | null; soma: number; dif: number | null; bate: boolean; novas?: number; ligadas?: number; ja?: number }) {
  return (
    <div className={bate ? "fi-prova ok" : "fi-prova"} aria-live="polite">
      {novas !== undefined && <div><span>{novas} {novas === 1 ? "nova" : "novas"}{ligadas ? ` · ${ligadas} ${ligadas === 1 ? "ligada" : "ligadas"} ao que você já tinha` : ""}{ja ? ` · ${ja} já importadas` : ""}</span></div>}
      <div><span>Soma das linhas</span><b>{brl(soma)}</b></div>
      {bate ? <b className="fi-ok"><Check size={18} aria-hidden="true" /> Igual ao total do banco</b>
        : <b className="fi-no"><TriangleAlert size={18} aria-hidden="true" /> {total === null ? "Informe o total do banco para conferir a soma" : `${dif! > 0 ? "Faltam" : "Sobram"} ${brl(Math.abs(dif!))} em relação ao banco`}</b>}
    </div>
  );
}

// Linha que o leitor nao entendeu: a pessoa corrige e usa
function Duvida({ t, fm, venc, onLinha, onFora }: { t: string; fm: string; venc: string | null; onLinha: (l: Linha) => void; onFora: () => void }) {
  const m = t.match(/^(\d{1,2})[\/.](\d{1,2})/);
  const fim = venc ?? `${fm}-28`;
  const ano = Number(fim.slice(0, 4));
  const di = m ? `${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}` : "";
  const [d, setD] = useState(di ? (`${ano}-${di}` <= fim ? `${ano}-${di}` : `${ano - 1}-${di}`) : `${addMonths(fm, -1)}-15`);
  const v0 = t.match(/([\d.]+,\s?[\dOolI]{1,2})\s*\S*$/)?.[1].replace(/\s/g, "").replace(/[Oo]/g, "0").replace(/[lI]/g, "1") ?? "";
  const [v, setV] = useState(v0);
  const [desc, setDesc] = useState(t.replace(/^\S+\s*/, "").replace(/[\d.]+,\s?[\dOolI]{1,2}\s*\S*$/, "").trim());
  const val = numero(v) ?? 0;
  return (
    <div className="fi-falta">
      <b>Uma linha ficou em dúvida</b><code>{t}</code>
      <div className="fi-form">
        <label>Data<input type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>
        <label>Valor (R$)<input value={v} inputMode="decimal" onChange={(e) => setV(e.target.value)} /></label>
        <label className="wide">Descrição<input value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
      </div>
      <div className="fi-nav"><Button onClick={onFora}>Ignorar</Button><Button variant="primary" disabled={!desc.trim() || !d || !(val > 0)} onClick={() => { const p = parcela(desc.trim()); onLinha({ d, desc: p.desc, v: val, tipo: "compra", n: 0, ...(p.parc ? { parc: p.parc } : {}) }); }}>Usar esta linha</Button></div>
    </div>
  );
}

// A soma nao bateu: digitar a linha que faltou ou lancar a diferenca como ajuste
function Faltou({ dif, onLinha, ajuste, onAjuste, fm }: { dif: number; onLinha: (l: Linha) => void; ajuste: boolean; onAjuste: (v: boolean) => void; fm: string }) {
  const [d, setD] = useState(`${addMonths(fm, -1)}-15`);
  const [desc, setDesc] = useState("");
  const [v, setV] = useState("");
  const val = numero(v) ?? Math.abs(dif);
  return (
    <div className="fi-falta">
      <b>Faltou alguma linha?</b>
      <div className="fi-form">
        <label>Data<input type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>
        <label>Valor (R$)<input value={v} inputMode="decimal" placeholder={fmt(Math.abs(dif))} onChange={(e) => setV(e.target.value)} /></label>
        <label className="wide">Descrição<input value={desc} placeholder="Como aparece na fatura" onChange={(e) => setDesc(e.target.value)} /></label>
      </div>
      <Button disabled={!desc.trim() || !d || !(val > 0)} onClick={() => { const p = parcela(desc.trim()); onLinha({ d, desc: p.desc, v: val, tipo: dif < 0 ? "credito" : "compra", n: 0, ...(p.parc ? { parc: p.parc } : {}) }); setDesc(""); setV(""); }}>Incluir {dif < 0 ? "estorno" : "compra"} de {brl(val)}</Button>
      <label className="check small"><input type="checkbox" checked={ajuste} onChange={(e) => onAjuste(e.target.checked)} /> Lançar {brl(Math.abs(dif))} como &quot;Ajuste da fatura&quot;</label>
    </div>
  );
}

const OPS: Record<Pergunta["kind"], { r: Resposta; t: string }[]> = {
  mesma: [{ r: "banco", t: "É a mesma" }, { r: "outra", t: "São duas compras" }],
  parcela: [{ r: "sim", t: "É essa parcela" }, { r: "outra", t: "É outra" }],
  assinatura: [{ r: "sim", t: "É essa assinatura" }, { r: "outra", t: "É outra" }],
  ausente: [{ r: "proxima", t: "Próxima fatura" }, { r: "manter", t: "Manter" }, { r: "apagar", t: "Apagar" }],
  subAusente: [{ r: "pular", t: "Não cobrou este mês" }, { r: "cancelar", t: "Cancelei" }, { r: "manter", t: "Manter" }],
};
function Item({ p, sug, r, onR }: { p: Pergunta; sug: Resposta; r?: Resposta; onR: (r: Resposta) => void }) {
  const l = "linha" in p ? p.linha : null;
  const ops = p.kind === "mesma" && p.difValor ? [{ r: "banco" as Resposta, t: `A mesma, ${brl(p.linha.v)}` }, { r: "meu" as Resposta, t: `A mesma, ${brl(p.g.v)}` }, { r: "outra" as Resposta, t: "São duas compras" }]
    : p.kind === "assinatura" && p.difValor ? [{ r: "novo" as Resposta, t: `É, e fica ${brl(p.linha.v)}` }, { r: "sim" as Resposta, t: "É, só este mês" }, { r: "outra" as Resposta, t: "É outra" }]
    : p.kind === "parcela" ? [{ r: "sim" as Resposta, t: `É a ${p.linha.parc![0]}ª de ${p.linha.parc![1]}` }, { r: "outra" as Resposta, t: "É outra" }] : OPS[p.kind];
  const titulo = { mesma: "Você já tinha lançado", parcela: "Parcela prevista", assinatura: "Assinatura", ausente: "Não veio na fatura", subAusente: "Assinatura que não veio" }[p.kind];
  const meu = p.kind === "mesma" ? { s: `Seu lançamento, ${dm(p.g.d)}`, t: p.g.desc, v: p.g.v } : p.kind === "parcela" ? { s: `Última: ${p.base.parc![0]} de ${p.base.parc![1]} · ${catLabel(p.base.cat)}`, t: p.base.desc, v: p.base.v }
    : p.kind === "assinatura" ? { s: "Sua assinatura", t: p.sub.desc, v: p.v } : p.kind === "ausente" ? { s: `Seu lançamento, ${dm(p.g.d)}${p.g.parc ? ` · ${p.g.parc[0]} de ${p.g.parc[1]}` : ""}`, t: p.g.desc, v: p.g.v } : { s: "Sua assinatura", t: p.sub.desc, v: p.v };
  return (
    <article className={r ? "fi-q feito" : "fi-q"}>
      <small className="fi-k">{titulo}{r ? " · respondido" : ""}</small>
      {l && <div className="fi-l"><span><small>Na fatura, {dm(l.d)}{l.parc ? ` · ${l.parc[0]} de ${l.parc[1]}` : ""}</small><b>{l.desc}</b></span><b>{brl(l.v)}</b></div>}
      <div className={l ? "fi-l sep" : "fi-l"}><span><small>{meu.s}</small><b>{meu.t}</b></span><b>{brl(meu.v)}</b></div>
      <div className="fi-ops" role="group" aria-label="Resposta">
        {ops.map((o) => <button key={o.r} type="button" aria-pressed={(r ?? sug) === o.r} onClick={() => onR(o.r)}>{o.t}</button>)}
      </div>
    </article>
  );
}
