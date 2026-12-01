"use client";
// Cartao "Sua situacao" do Inicio: os 5 pilares em linha e o que corrigir primeiro (a tela completa e Meu plano)
import { CheckCircle2, ChevronRight, TriangleAlert } from "lucide-react";
import type { Estado, Pilar, Problema } from "@/lib/plano";
import type { PlanoData } from "./planoData";
import { Button, brl } from "./ui";

export const EST: Record<Estado, { t: string; tone: "pos" | "warn" | "neg" | "neutral" }> = {
  ok: { t: "em dia", tone: "pos" }, atencao: { t: "atenção", tone: "warn" }, problema: { t: "problema", tone: "neg" }, dados: { t: "faltam dados", tone: "neutral" },
};
// mes no vermelho aparece com o sinal; os outros sao quanto custa
export const valorDe = (p: Problema) => (p.valor === null ? "" : `${p.id.startsWith("vermelho:") ? "−" : ""}${brl(p.valor)}${p.porMes ? "/mês" : ""}`);
const CURTO: Record<Pilar["id"], string> = { sobra: "Sobra", contas: "Contas", dividas: "Dívidas", reserva: "Reserva", metas: "Metas" };
const anexaMais = (n: number) => (n > 0 ? ` · mais ${n} em Meu plano` : "");

export function PlanoCard({ data, onOpen }: { data: PlanoData; onOpen: () => void }) {
  const p = data.problemas[0];
  return (
    <section className="pl-home">
      <div className="pl-home-head"><h2>Sua situação</h2>
        <Button variant="link" size="sm" onClick={onOpen}>ver meu plano <ChevronRight size={14} aria-hidden="true" /></Button></div>
      <div className="pl-home-pils">
        {data.pilares.map((x) => (
          <div key={x.id} className={`pl-mini ${x.estado}`}><span className="pl-mini-bar" aria-hidden="true" /><b>{CURTO[x.id]}</b><small>{EST[x.estado].t === "faltam dados" ? "sem dados" : EST[x.estado].t}</small></div>
        ))}
      </div>
      {p ? (
        <button type="button" className="pl-home-top" onClick={onOpen}>
          <TriangleAlert size={20} aria-hidden="true" />
          <span><small>Corrigir primeiro{anexaMais(data.problemas.length - 1)}</small><b>{p.titulo}</b></span>
          {p.valor !== null && <span className="pl-home-v">{valorDe(p)}</span>}
        </button>
      ) : <p className="pl-home-ok"><CheckCircle2 size={16} aria-hidden="true" /> Nada para corrigir agora.</p>}
    </section>
  );
}
