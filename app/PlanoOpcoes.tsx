"use client";
// Meu plano: opcoes de cada pessoa (meses de reserva, quanto guardar, qual divida primeiro e folga na conta)
import { useState } from "react";
import type { GastosSetup } from "@/lib/gastos";
import { FAIXAS } from "@/lib/plano";
import { Button, Fold, Segmented, brl } from "./ui";

type Plan = NonNullable<GastosSetup["plan"]>;
const MESES = [3, 6, 9, 12];
const SOBRA = [5, 10, 20, 30];
const numero = (s: string) => {
  let t = s.replace(/[\sR$%]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const v = Number(t);
  return t !== "" && Number.isFinite(v) && v >= 0 ? v : null;
};
const mesesTxt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

// Escolha da meta da reserva: usada aqui e na folha do pilar Reserva
export function ReservaMeses({ meses, gasto, onSave }: { meses: number; gasto: number | null; onSave: (v: number) => void }) {
  const [outro, setOutro] = useState(!MESES.includes(meses));
  const [txt, setTxt] = useState(MESES.includes(meses) ? "" : mesesTxt(meses));
  const v = numero(txt);
  const ok = v !== null && v >= 1 && v <= 60;
  return (
    <div className="pl-op">
      <b>Meses de reserva</b>
      <Segmented label="Meses de reserva" value={outro ? "outro" : String(meses)} options={[...MESES.map((x) => ({ id: String(x), label: `${x} meses` })), { id: "outro", label: "Outro" }]}
        onChange={(x) => { if (x === "outro") setOutro(true); else { setOutro(false); onSave(Number(x)); } }} />
      {outro && (
        <form className="pl-op-f" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(Math.round(v * 10) / 10); }}>
          <input value={txt} inputMode="decimal" aria-label="Quantos meses de reserva" placeholder="ex.: 4" onChange={(e) => setTxt(e.target.value)} /><span>meses</span>
          <Button type="submit" size="sm" disabled={!ok}>Salvar</Button>
        </form>
      )}
      <small>{gasto ? `${mesesTxt(meses)} ${meses === 1 ? "mês" : "meses"} = ${brl(meses * gasto)} (gasto médio de ${brl(gasto)}). ` : ""}Quem tem renda que varia, é autônomo ou sustenta outras pessoas costuma preferir mais meses; com renda estável, menos.</small>
    </div>
  );
}

export default function PlanoOpcoes({ plan, reservaMeses, gasto, onPlan, onReserva }: {
  plan: Plan | undefined; reservaMeses: number; gasto: number | null; onPlan: (p: Plan) => void; onReserva: (v: number) => void;
}) {
  const sobra = Math.round((plan?.sobraAlvo ?? FAIXAS.sobraOk) * 100);
  const [folgaTxt, setFolgaTxt] = useState(plan?.folga !== undefined ? plan.folga.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "");
  const [auto, setAuto] = useState(plan?.folga === undefined);
  const f = numero(folgaTxt);
  return (
    <Fold title="Do meu jeito" id="pl-opcoes" meta="reserva, guardar, dívida, folga">
      <div className="ui-card pl-ops">
        <ReservaMeses key={reservaMeses} meses={reservaMeses} gasto={gasto} onSave={onReserva} />
        <div className="pl-op">
          <b>Quanto quero que sobre por mês</b>
          <Segmented label="Quanto quero que sobre" value={String(sobra)} options={[...new Set([...SOBRA, sobra])].sort((a, b) => a - b).map((x) => ({ id: String(x), label: `${x}%` }))}
            onChange={(x) => onPlan({ ...plan, sobraAlvo: Number(x) / 100 })} />
          <small>Parte do que entra. O pilar Sobra fica &quot;em dia&quot; a partir daqui.</small>
        </div>
        <div className="pl-op">
          <b>Qual dívida vem primeiro</b>
          <Segmented label="Qual dívida vem primeiro" value={plan?.divida ?? "juros"} options={[{ id: "juros", label: "Maior juro" }, { id: "saldo", label: "Menor saldo" }, { id: "parcela", label: "Maior parcela" }]}
            onChange={(x) => onPlan({ ...plan, divida: x })} />
          <small>{(plan?.divida ?? "juros") === "juros" ? "Paga menos juros no total." : plan?.divida === "saldo" ? "Termina uma dívida mais cedo e anima a continuar." : "Libera mais dinheiro por mês quando acabar."}</small>
        </div>
        <div className="pl-op">
          <b>Folga que fica na conta</b>
          <Segmented label="Folga na conta" value={auto ? "auto" : "valor"} options={[{ id: "auto", label: "Automática" }, { id: "valor", label: "Escolher valor" }]}
            onChange={(x) => { setAuto(x === "auto"); if (x === "auto" && plan?.folga !== undefined) { const { folga: _f, ...rest } = plan; void _f; onPlan(rest); } }} />
          {!auto && (
            <form className="pl-op-f" onSubmit={(e) => { e.preventDefault(); if (f !== null) onPlan({ ...plan, folga: Math.round(f * 100) / 100 }); }}>
              <span>R$</span><input value={folgaTxt} inputMode="decimal" aria-label="Folga na conta em reais" placeholder="500,00" onChange={(e) => setFolgaTxt(e.target.value)} />
              <Button type="submit" size="sm" disabled={f === null}>Salvar</Button>
            </form>
          )}
          <small>{auto ? "O passo a passo não mexe no saldo com que este mês fecha." : "O passo a passo só usa o que passar deste valor."}</small>
        </div>
      </div>
    </Fold>
  );
}
