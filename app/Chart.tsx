"use client";
import type { LatestDoc } from "@/lib/types";

const dia = (t: number) => new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" });

// Grafico simples: fechamento, SMA e HMA, com faixa verde nos dias em que a estrategia esteve comprada
// e uma seta em cada entrada (para cima) e saida (para baixo) do robo
export default function Chart({ chart }: { chart: LatestDoc["chart"] }) {
  const W = 640;
  const H = 220;
  const vals = [...chart.close, ...chart.sma.filter((v): v is number => v !== null)];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const n = chart.close.length;
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo || 1)) * (H - 22) - 11;
  const path = (arr: (number | null)[]) =>
    arr.map((v, i) => (v === null ? "" : `${i === 0 || arr[i - 1] === null ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join("");
  const bands: [number, number][] = [];
  chart.on.forEach((on, i) => {
    if (on && (i === 0 || !chart.on[i - 1])) bands.push([i, i]);
    if (on) bands[bands.length - 1][1] = i;
  });
  // entrada: o dia em que passou a estar comprado; saida: o dia em que deixou de estar
  const marcas = chart.on.flatMap((on, i) => (i > 0 && on !== chart.on[i - 1] ? [{ i, entrada: on }] : []));
  const px = (v: number) => (v >= 100 ? v.toLocaleString("pt-BR", { maximumFractionDigits: 0 }) : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Preço, SMA e HMA, com as entradas e saídas do robô">
      {bands.map(([a, b]) => (
        <rect key={a} x={x(a)} y={0} width={Math.max(1, x(b) - x(a))} height={H} className="band" />
      ))}
      <path d={path(chart.sma)} className="l-sma" />
      <path d={path(chart.hma)} className="l-hma" />
      <path d={path(chart.close)} className="l-close" />
      {marcas.map(({ i, entrada }) => {
        const cx = x(i), cy = y(chart.close[i]);
        const d = entrada ? `M${cx},${cy + 4} l-7,12 h14 z` : `M${cx},${cy - 4} l-7,-12 h14 z`;
        return (
          <path key={i} d={d} className={entrada ? "mk-in" : "mk-out"}>
            <title>{`${entrada ? "Entrada" : "Saída"} em ${dia(chart.t[i])} a ${px(chart.close[i])}`}</title>
          </path>
        );
      })}
    </svg>
  );
}
