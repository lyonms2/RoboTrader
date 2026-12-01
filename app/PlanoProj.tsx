"use client";
// Meu plano: proximos 12 meses (saldo no fim de cada mes) e o "e se?" (so simula: nada e gravado)
import { useMemo, useState, type CSSProperties } from "react";
import { Flag, TrendingDown } from "lucide-react";
import { monthLabel } from "@/lib/gastos";
import { projecao, vermelho, type ESe } from "@/lib/plano";
import type { PlanoData } from "./planoData";
import { Badge, Button, Card, Section, Sheet, brl } from "./ui";

const ALTURA = 130; // px das barras (acima + abaixo do zero)
const numero = (s: string) => {
  let t = s.replace(/[\sR$]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const v = Number(t);
  return Number.isFinite(v) && v > 0 ? v : 0;
};
const sinal = (v: number) => `${v > 0 ? "+" : ""}${brl(v)}`;

export default function PlanoProj({ data, sel, onSel, onDados }: { data: PlanoData; sel: string | null; onSel: (m: string) => void; onDados: () => void }) {
  const [ese, setEse] = useState<ESe>({});
  const [form, setForm] = useState<"menos" | "parcela" | null>(null);
  const on = !!(ese.entra || ese.menos || ese.parcela);
  const base = data.proj;
  const p = useMemo(() => (on ? projecao(data.input, 12, ese) : base), [on, ese, base, data.input]);
  const titulo = "Próximos 12 meses";
  if (!base.ok)
    return <Section title={titulo} id="pl-proj"><Card><p className="pl-proj-vazio">{base.motivo}</p><Button size="sm" onClick={onDados}>Arrumar os dados</Button></Card></Section>;

  const red = vermelho(p), redBase = vermelho(base);
  const cur = p.meses.find((x) => x.m === sel) ?? red?.primeiro ?? p.meses[0];
  // as barras comparam com a previsao sem o "e se": a escala vale para as duas
  const vals = [...p.meses, ...base.meses].map((x) => x.fim);
  const pos = Math.max(0, ...vals), neg = Math.max(0, ...vals.map((v) => -v));
  const baixo = neg > 0 ? Math.max(16, Math.round((ALTURA * neg) / (pos + neg))) : 0;
  const cima = ALTURA - baixo;
  const alt = (v: number) => (v >= 0 ? (pos > 0 ? (v / pos) * cima : 0) : neg > 0 ? (-v / neg) * baixo : 0);
  const marcos = p.meses.flatMap((x) => x.marcos.map((t) => ({ m: x.m, t })));
  const fim = p.meses[p.meses.length - 1], fimBase = base.meses[base.meses.length - 1];

  return (
    <Section title={titulo} id="pl-proj" info={<><p>Quanto deve sobrar nas contas no fim de cada mês, se tudo seguir como está.</p><p>{base.premissas.join(" ")}</p><p>É uma estimativa, não uma garantia.</p></>}>
      <p className="pl-note">Quanto deve sobrar nas contas no fim de cada mês. Hoje: {brl(base.meses[0].ini)}.</p>
      {base.alerta && <p className="pl-alerta">{base.alerta}</p>}
      <Card className="pl-proj">
        <div className="pl-bars" role="group" aria-label="Saldo previsto por mês" style={{ "--cima": `${cima}px`, "--baixo": `${baixo}px` } as CSSProperties}>
          {p.meses.map((x, i) => {
            const b = base.meses[i];
            return (
              <button key={x.m} type="button" className={`pl-bar${x.m === cur.m ? " on" : ""}${x.fim < -0.5 ? " neg" : ""}`} aria-pressed={x.m === cur.m}
                aria-label={`${monthLabel(x.m, true)}: ${brl(x.fim)}`} title={`${monthLabel(x.m, true)}: ${brl(x.fim)}`} onClick={() => onSel(x.m)}>
                <span className="pl-bar-up"><i style={{ height: x.fim >= 0 ? Math.max(3, alt(x.fim)) : 0 }} />{on && b.fim >= 0 && <em style={{ bottom: alt(b.fim) }} />}</span>
                {baixo > 0 && <span className="pl-bar-down"><i style={{ height: x.fim < 0 ? Math.max(3, alt(x.fim)) : 0 }} />{on && b.fim < 0 && <em style={{ top: alt(b.fim) }} />}</span>}
                <span className="pl-bar-l">{monthLabel(x.m).slice(0, 1).toUpperCase()}</span>
              </button>
            );
          })}
        </div>
        {on && <p className="pl-leg"><span aria-hidden="true" /> sem a simulação</p>}

        <div className="pl-mes" aria-live="polite">
          <div className="pl-mes-h"><b>{monthLabel(cur.m, true).split(" de ")[0]} fecha com</b><b className={cur.fim < -0.5 ? "neg" : undefined}>{brl(cur.fim)}</b></div>
          <dl className="pl-conta mini">
            <div><dt>Saldo no começo</dt><dd>{brl(cur.ini)}</dd></div>
            {cur.linhas.map((l) => <div key={l.id} className={l.id.startsWith("ese:") ? "sim" : undefined}><dt>{l.label}</dt><dd className={l.v > 0 ? "pos" : undefined}>{sinal(l.v)}</dd></div>)}
          </dl>
        </div>
        {marcos.length > 0 && <ul className="pl-marcos">{marcos.slice(0, 4).map((x, i) => (
          <li key={i} className={x.t.startsWith("Acaba") ? "pos" : undefined}><Flag size={14} aria-hidden="true" /><span><b>{monthLabel(x.m)}</b> · {x.t}</span></li>
        ))}</ul>}
        {red && <p className="pl-red"><TrendingDown size={16} aria-hidden="true" /> {red.n > 1 ? `${red.n} meses no vermelho; o pior é ${monthLabel(red.pior.m)} (${brl(red.pior.fim)}).` : `${monthLabel(red.primeiro.m, true)} fecha no vermelho (${brl(red.primeiro.fim)}).`}</p>}
      </Card>

      {on && (
        <Card className="pl-sim">
          <div className="pl-sim-h"><b>Simulação</b><Badge tone="info">não grava nada</Badge><Button variant="link" size="sm" onClick={() => setEse({})}>limpar</Button></div>
          <p>{[ese.menos ? `gastar ${brl(ese.menos)} a menos por mês` : "", ese.entra ? `entrar ${brl(ese.entra)} a mais por mês` : "", ese.parcela ? `parcela nova de ${brl(ese.parcela.v)} por ${ese.parcela.n} ${ese.parcela.n > 1 ? "meses" : "mês"}` : ""].filter(Boolean).join(" + ")}</p>
          <dl className="pl-conta mini">
            <div><dt>{monthLabel(fim.m, true)} fecha com</dt><dd>{brl(fim.fim)} <small className={fim.fim >= fimBase.fim ? "pos" : "neg"}>({sinal(fim.fim - fimBase.fim)})</small></dd></div>
            <div><dt>Meses no vermelho</dt><dd>{red?.n ?? 0} <small>(antes: {redBase?.n ?? 0})</small></dd></div>
          </dl>
        </Card>
      )}
      <div className="pl-ese">
        <Button onClick={() => setForm("menos")}>E se eu gastar menos?</Button>
        <Button onClick={() => setForm("parcela")}>E uma parcela nova?</Button>
      </div>
      <Sheet open={!!form} onClose={() => setForm(null)} title={form === "parcela" ? "E se eu fizer uma parcela nova?" : "E se eu gastar menos ou ganhar mais?"}>
        {form && <EseForm key={form} kind={form} ese={ese} onOk={(e) => { setEse(e); setForm(null); }} />}
      </Sheet>
    </Section>
  );
}

function EseForm({ kind, ese, onOk }: { kind: "menos" | "parcela"; ese: ESe; onOk: (e: ESe) => void }) {
  const txt = (v?: number) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "");
  const [a, setA] = useState(kind === "menos" ? txt(ese.menos) : txt(ese.parcela?.v));
  const [b, setB] = useState(kind === "menos" ? txt(ese.entra) : ese.parcela ? String(ese.parcela.n) : "");
  const va = numero(a), vb = numero(b);
  const n = Math.min(120, Math.floor(vb));
  const ok = kind === "menos" ? va > 0 || vb > 0 : va > 0 && n >= 1;
  return (
    <form className="pl-form" onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      onOk(kind === "menos" ? { ...ese, menos: va || undefined, entra: vb || undefined } : { ...ese, parcela: { v: va, n } });
    }}>
      <label>{kind === "menos" ? "Gastar a menos por mês (R$)" : "Valor da parcela (R$)"}<input value={a} inputMode="decimal" onChange={(e) => setA(e.target.value)} placeholder="200,00" autoFocus /></label>
      <label>{kind === "menos" ? "Entrar a mais por mês (R$)" : "Quantas parcelas"}<input value={b} inputMode={kind === "menos" ? "decimal" : "numeric"} onChange={(e) => setB(e.target.value)} placeholder={kind === "menos" ? "0,00" : "10"} /></label>
      <p className="pl-note">Vale a partir do mês que vem. É só uma simulação: nada é gravado.</p>
      <Button type="submit" variant="primary" block disabled={!ok}>Simular</Button>
    </form>
  );
}
