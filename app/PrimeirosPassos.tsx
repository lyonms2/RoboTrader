"use client";
// Inicio: roteiro curto de quem esta comecando. Some sozinho quando tudo foi feito (ou no X)
import { useEffect, useState } from "react";
import { Check, ChevronRight, X } from "lucide-react";
import { EMPTY_SETUP, accountsStatus, type GastosSetup } from "@/lib/gastos";
import { base } from "@/lib/plano";
import { saveSetup } from "./gastosShared";
import { ask, tell } from "./Dialog";
import { isReadOnly } from "@/lib/paths";
import type { Money } from "./planoData";
import { Button, Card, Progress } from "./ui";

type Passo = { id: string; titulo: string; texto: string; feito: boolean; acao: string; ir: () => void; pular?: string };
export type IrPasso = (tela: "bens" | "lanc" | "cards" | "invest", anchor?: string) => void;

// O que ja foi feito sai dos proprios dados; "nao tenho" fica guardado em plan.inicio
export function passosIniciais(money: Money, ir: IrPasso, lancar?: () => void): Passo[] {
  const { months, setup, cfg } = money;
  const pulou = new Set(setup.plan?.inicio ?? []);
  const contas = accountsStatus(months, setup).rows;
  const l: Passo[] = [
    { id: "saldo", titulo: "Informe o saldo das suas contas", texto: "O saldo que aparece hoje no app do banco.", feito: contas.some((r) => r.acc.balance !== undefined && !!r.acc.at), acao: "Informar saldo", ir: () => ir("bens") },
    { id: "extrato", titulo: "Importe 2 meses de extrato", texto: "Arquivo OFX ou CSV do banco. Com 2 meses fechados, o site calcula suas médias.", feito: base(months).ok, acao: "Importar", ir: () => (lancar ? lancar() : ir("lanc")) },
    { id: "entrada", titulo: "Cadastre o que entra todo mês", texto: "Salário, aluguel recebido, pensão...", feito: setup.fixos.some((f) => f.entrada), acao: "Cadastrar", ir: () => ir("lanc", "mes-contas"), pular: "não tenho renda fixa" },
    { id: "fixos", titulo: "Cadastre suas contas fixas", texto: "Aluguel, luz, internet: o site avisa antes de vencer.", feito: setup.fixos.some((f) => !f.entrada && !f.once), acao: "Cadastrar", ir: () => ir("lanc", "mes-contas"), pular: "não tenho" },
    { id: "cartao", titulo: "Cadastre seu cartão", texto: "Dia que fecha e dia que vence.", feito: setup.cards.length > 0, acao: "Cadastrar", ir: () => ir("cards"), pular: "não uso cartão" },
    { id: "reserva", titulo: "Cadastre o que você guarda", texto: "Cofrinho, reserva ou investimento.", feito: (cfg.finance ?? []).some((x) => x.kind !== "bem"), acao: "Cadastrar", ir: () => ir("invest"), pular: "ainda não guardo" },
  ];
  return l.map((p) => ({ ...p, feito: p.feito || pulou.has(p.id) }));
}

export default function PrimeirosPassos({ money, onIr, onLaunch }: { money: Money; onIr: IrPasso; onLaunch?: () => void }) {
  const [local, setLocal] = useState<string[] | null>(null); // aparece na hora; grava depois
  // espera os dados chegarem (senao pisca para quem ja fez tudo)
  const carregou = money.setup !== EMPTY_SETUP;
  const [pronto, setPronto] = useState(false);
  useEffect(() => { if (!carregou) return; const t = setTimeout(() => setPronto(true), 1200); return () => clearTimeout(t); }, [carregou]);
  const inicio = local ?? money.setup.plan?.inicio ?? [];
  const m: Money = local ? { ...money, setup: { ...money.setup, plan: { ...money.setup.plan, inicio: local } } } : money;
  const passos = passosIniciais(m, onIr, onLaunch);
  const n = passos.filter((p) => p.feito).length;
  if (!pronto || inicio.includes("fim") || n === passos.length || isReadOnly()) return null;
  const grava = (l: string[]) => {
    const antes = local;
    setLocal(l);
    const plan: GastosSetup["plan"] = { ...money.setup.plan, inicio: l };
    void (async () => saveSetup({ plan }, ["plan"]))().catch((e) => { setLocal(antes); void tell(`Não salvou: ${String(e)}`); });
  };
  const agora = passos.find((p) => !p.feito)!;
  return (
    <Card as="section" className="pp">
      <div className="pp-head">
        <div><h2>Primeiros passos</h2><span>{n} de {passos.length} feitos</span></div>
        <Button variant="icon" aria-label="Esconder os primeiros passos" icon={<X size={18} aria-hidden="true" />}
          onClick={async () => { if (await ask("Esconder os primeiros passos? A Ajuda continua com o passo a passo completo.")) grava([...inicio, "fim"]); }} />
      </div>
      <Progress value={n / passos.length} tone="accent" label="Primeiros passos feitos" />
      <ol className="pp-list">
        {passos.map((p, i) => (
          <li key={p.id} className={p.feito ? "feito" : p.id === agora.id ? "agora" : undefined}>
            <span className="pl-step-n" aria-hidden="true">{p.feito ? <Check size={16} /> : i + 1}</span>
            <div className="pp-t">
              <b>{p.titulo}</b>
              {p.id === agora.id && <>
                <p>{p.texto}</p>
                <div className="pp-b">
                  <Button variant="primary" onClick={p.ir}>{p.acao}</Button>
                  {p.pular && <Button variant="ghost" onClick={() => grava([...new Set([...inicio, p.id])])}>{p.pular}</Button>}
                </div>
              </>}
            </div>
            {!p.feito && p.id !== agora.id && <Button variant="icon" className="pp-ir" aria-label={`${p.acao}: ${p.titulo}`} icon={<ChevronRight size={18} aria-hidden="true" />} onClick={p.ir} />}
          </li>
        ))}
      </ol>
    </Card>
  );
}
