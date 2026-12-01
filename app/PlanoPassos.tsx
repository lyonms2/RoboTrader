"use client";
// Meu plano: passo a passo (ordem sugerida pelo site; o membro muda a ordem ou pula)
import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, X } from "lucide-react";
import { monthLabel, type GastosSetup } from "@/lib/gastos";
import { passos, type Passo } from "@/lib/plano";
import type { PlanoData } from "./planoData";
import { Button, Section, brl } from "./ui";

type Plan = NonNullable<GastosSetup["plan"]>;
const quandoDe = (p: Passo) => (p.estado === "feito" ? "feito" : p.tipo === "investir" ? (p.estado === "agora" ? "agora" : "depois")
  : p.estado === "agora" ? (p.foraPrazo && p.tipo === "meta" ? "agora · não cabe no prazo" : p.quando && p.tipo !== "dia" ? `agora · até ${monthLabel(p.quando)}` : "agora")
  : p.estado === "naocabe" ? (p.quando ? `não cabe · ${monthLabel(p.quando)}` : "não cabe") : p.quando ? monthLabel(p.quando) : "sem data");

export default function PlanoPassos({ data, plan, onPlan }: { data: PlanoData; plan: Plan | undefined; onPlan?: (p: Plan) => void }) {
  const [edit, setEdit] = useState(false);
  const r = useMemo(() => passos(data.input, plan), [data.input, plan]);
  const ids = r.lista.map((x) => x.id);
  const mover = (i: number, d: -1 | 1) => {
    const l = [...ids];
    [l[i], l[i + d]] = [l[i + d], l[i]];
    // os pulados guardam o lugar no fim da ordem
    onPlan?.({ ...plan, order: [...l, ...r.pulados.map((x) => x.id)] });
  };
  const pular = (id: string) => onPlan?.({ ...plan, skip: [...new Set([...(plan?.skip ?? []), id])] });
  const voltar = (id: string) => onPlan?.({ ...plan, skip: (plan?.skip ?? []).filter((x) => x !== id) });
  const mudou = !!plan?.order?.length || !!plan?.skip?.length;
  return (
    <Section title="Meu passo a passo" id="pl-passos"
      info={<><p>O primeiro passo aberto recebe o que sobra até completar; depois o seguinte começa.</p><p>Cada mês usa só o que passa do saldo com que este mês fecha, sem deixar nenhum mês seguinte abaixo dele: por isso as datas são cautelosas.</p><p>A ordem é uma sugestão de organização. Você pode mudar ou pular.</p></>}
      action={onPlan && <Button variant="link" size="sm" onClick={() => setEdit(!edit)}>{edit ? "pronto" : "mudar a ordem"}</Button>}>
      {!r.ok && <p className="pl-note">As datas aparecem quando houver saldo e 2 meses fechados.</p>}
      <ol className="pl-steps">
        {r.lista.map((p, i) => (
          <li key={p.id} className={p.estado}>
            <span className="pl-step-n" aria-hidden="true">{p.estado === "feito" ? <Check size={16} /> : i + 1}</span>
            <div className="pl-step-t">
              <div className="pl-step-h"><b>{p.nome}</b><span className="pl-step-q">{quandoDe(p)}</span></div>
              <p>{p.frase}{p.porMes ? ` Cerca de ${brl(p.porMes)} por mês.` : ""}</p>
              {edit && (
                <div className="pl-step-e">
                  <Button variant="icon" disabled={i === 0} aria-label={`Subir ${p.nome}`} icon={<ChevronUp size={18} aria-hidden="true" />} onClick={() => mover(i, -1)} />
                  <Button variant="icon" disabled={i === ids.length - 1} aria-label={`Descer ${p.nome}`} icon={<ChevronDown size={18} aria-hidden="true" />} onClick={() => mover(i, 1)} />
                  <Button variant="ghost" icon={<X size={16} aria-hidden="true" />} onClick={() => pular(p.id)}>Pular</Button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {r.pulados.length > 0 && (
        <div className="pl-skip"><span>Pulados:</span>{r.pulados.map((x) => (
          <span key={x.id} className="pl-skip-i">{x.nome}{onPlan && <Button variant="link" size="sm" onClick={() => voltar(x.id)}>trazer de volta</Button>}</span>
        ))}</div>
      )}
      {edit && mudou && <Button onClick={() => onPlan?.({ ...plan, order: [], skip: [] })}>Voltar à ordem sugerida</Button>}
    </Section>
  );
}
