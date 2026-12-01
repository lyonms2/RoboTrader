"use client";
// Fechamento do mes: folha de um minuto (o que sobrou, o que subiu e caiu, o que melhorou e o que olhar agora)
import { useMemo, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, CalendarCheck, ChevronLeft, ChevronRight, X } from "lucide-react";
import { catLabel, monthLabel, todayBR } from "@/lib/gastos";
import { fechamento, mesesFechados, type Fechamento as Dados } from "@/lib/fechamento";
import type { Money } from "./planoData";
import { Button, Money as Valor, Sheet, Stat, brl, fmt } from "./ui";

const nomeMes = (m: string) => monthLabel(m, true).split(" de ")[0];
const pct = (v: number) => `${fmt(v * 100, 1)}%`;
// "R$ 10,00 a mais que em outubro"
const contra = (v: number, m: string) => { const n = nomeMes(m).toLowerCase(); return Math.abs(v) < 0.005 ? `igual a ${n}` : `${brl(Math.abs(v))} a ${v > 0 ? "mais" : "menos"} que em ${n}`; };
const sinal = (v: number) => `${v > 0.004 ? "+" : ""}${brl(v)}`;

// Frases do que olhar: so fatos da conta da pessoa
function olhar(f: Dados): string[] {
  const l: string[] = [];
  if (f.sobrou < -0.004) l.push(`Saiu ${brl(-f.sobrou)} a mais do que entrou.`);
  if (f.abertas.length) l.push(`${f.abertas.length === 1 ? "Uma conta ficou" : `${f.abertas.length} contas ficaram`} sem pagamento achado: ${f.abertas.slice(0, 3).map((x) => x.desc).join(", ")}.`);
  for (const o of f.orcamento.slice(0, 2)) l.push(`${catLabel(o.cat)} passou ${brl(o.v - o.lim)} do limite que você definiu.`);
  if (f.subiu[0]) l.push(`${catLabel(f.subiu[0].cat)} foi o que mais subiu: ${brl(f.subiu[0].dif)} acima da sua média.`);
  return l.slice(0, 3);
}

// Aviso do Inicio nos primeiros dias do mes (some depois de aberto)
export function FechamentoAviso({ money, onVer, onFechar }: { money: Money; onVer: (m: string) => void; onFechar: (m: string) => void }) {
  const m = mesesFechados(money.months)[0];
  const hoje = todayBR();
  if (!m || Number(hoje.slice(8, 10)) > 10 || (money.setup.plan?.fechado ?? "") >= m) return null;
  const f = fechamento(money.months, money.setup, m);
  return (
    <section className="fx-aviso">
      <button type="button" onClick={() => onVer(m)}>
        <CalendarCheck size={20} aria-hidden="true" />
        <span><b>{nomeMes(m)} fechou</b><small>{f.sobrou >= 0 ? `sobraram ${brl(f.sobrou)}` : `faltaram ${brl(-f.sobrou)}`}{f.taxa !== null && f.sobrou >= 0 ? ` (${pct(f.taxa)} do que entrou)` : ""}</small></span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      <Button variant="icon" aria-label="Dispensar o fechamento" icon={<X size={16} aria-hidden="true" />} onClick={() => onFechar(m)} />
    </section>
  );
}

export default function FechamentoSheet({ money, mes, onMes, onClose }: { money: Money; mes: string | null; onMes: (m: string) => void; onClose: () => void }) {
  const lista = useMemo(() => mesesFechados(money.months), [money.months]);
  const f = useMemo(() => (mes ? fechamento(money.months, money.setup, mes, money.nwHist) : null), [mes, money.months, money.setup, money.nwHist]);
  const [tudo, setTudo] = useState(false);
  if (!mes || !f) return null;
  const i = lista.indexOf(mes);
  const max = Math.max(1, ...f.evol.map((x) => Math.abs(x.sobrou)));
  const avisos = olhar(f);
  return (
    <Sheet open onClose={onClose} title={`Fechamento de ${nomeMes(mes).toLowerCase()}`} width={620}>
      <div className="fx">
        <div className="fx-nav">
          <Button variant="icon" aria-label="Mês anterior" disabled={i < 0 || i >= lista.length - 1} icon={<ChevronLeft size={18} aria-hidden="true" />} onClick={() => onMes(lista[i + 1])} />
          <b>{monthLabel(mes, true)}</b>
          <Button variant="icon" aria-label="Mês seguinte" disabled={i <= 0} icon={<ChevronRight size={18} aria-hidden="true" />} onClick={() => onMes(lista[i - 1])} />
        </div>
        <div className="fx-top">
          <span>{f.sobrou >= 0 ? "Sobrou" : "Faltou"}</span>
          <Valor value={Math.abs(f.sobrou)} size="xl" tone={f.sobrou >= 0 ? "pos" : "neg"} />
          <small>{f.taxa === null ? "nenhuma entrada no mês" : f.taxa >= 0 ? `${pct(f.taxa)} do que entrou` : `saiu ${pct(-f.taxa)} além do que entrou`}{f.ant ? ` · em ${nomeMes(f.ant.m).toLowerCase()}: ${f.ant.sobrou >= 0 ? "sobraram" : "faltaram"} ${brl(Math.abs(f.ant.sobrou))}` : ""}</small>
        </div>
        <div className="fx-two">
          <Stat label="Entrou" value={<Valor value={f.entrou} size="md" />} hint={f.ant ? contra(f.entrou - f.ant.entrou, f.ant.m) : undefined} />
          <Stat label="Saiu" value={<Valor value={f.saiu} size="md" />} hint={f.ant ? contra(f.saiu - f.ant.saiu, f.ant.m) : undefined} />
        </div>
        {f.unicos > 0.004 && <p className="pl-note">Inclui {brl(f.unicos)} que você marcou como &quot;foi só uma vez&quot;.</p>}

        {avisos.length > 0 && <div className="fx-olhar"><h3>O que olhar</h3><ul>{avisos.map((x) => <li key={x}>{x}</li>)}</ul></div>}

        {(f.subiu.length > 0 || f.caiu.length > 0) && (
          <div>
            <h3>Contra a sua média</h3>
            <dl className="pl-conta mini fx-var">
              {[...f.subiu, ...f.caiu].slice(0, tudo ? 6 : 4).map((x) => (
                <div key={x.cat}><dt>{x.dif > 0 ? <ArrowUp size={14} className="neg" aria-label="subiu" /> : <ArrowDown size={14} className="pos" aria-label="caiu" />} {catLabel(x.cat)}</dt>
                  <dd><b className={x.dif > 0 ? "neg" : "pos"}>{sinal(x.dif)}</b> <small>{brl(x.v)}</small></dd></div>
              ))}
            </dl>
            {!tudo && f.subiu.length + f.caiu.length > 4 && <Button variant="link" size="sm" onClick={() => setTudo(true)}>ver todas</Button>}
            <p className="pl-note">Média dos meses anteriores (até 3), pela data da compra. Inclui o cartão.</p>
          </div>
        )}

        {f.foto && (
          <div>
            <h3>O que mudou no patrimônio</h3>
            <dl className="pl-conta mini">
              <div><dt>Líquido</dt><dd>{brl(f.foto.fim.net)} <small className={f.foto.fim.net >= f.foto.ini.net ? "pos" : "neg"}>({sinal(f.foto.fim.net - f.foto.ini.net)})</small></dd></div>
              <div><dt>Reserva</dt><dd>{brl(f.foto.fim.reserva)} <small className={f.foto.fim.reserva >= f.foto.ini.reserva ? "pos" : "neg"}>({sinal(f.foto.fim.reserva - f.foto.ini.reserva)})</small></dd></div>
              <div><dt>Dívidas</dt><dd>{brl(f.foto.fim.dividas)} <small className={f.foto.fim.dividas <= f.foto.ini.dividas ? "pos" : "neg"}>({sinal(f.foto.fim.dividas - f.foto.ini.dividas)})</small></dd></div>
            </dl>
          </div>
        )}

        {f.evol.length > 1 && (
          <div>
            <h3>Quanto sobrou, mês a mês</h3>
            <ul className="fx-evol">
              {f.evol.map((x) => (
                <li key={x.m} className={x.m === mes ? "on" : undefined}><span>{monthLabel(x.m)}</span>
                  <i aria-hidden="true"><em className={x.sobrou < 0 ? "neg" : undefined} style={{ "--p": Math.abs(x.sobrou) / max } as CSSProperties} /></i>
                  <b className={x.sobrou < 0 ? "neg" : undefined}>{brl(x.sobrou)}</b></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Sheet>
  );
}
