import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { nearest, segments, ticks } from "../chart";
import { dateTime } from "../format";
import type { History, HistoryPoint } from "../types";

interface Series {
  label: string;
  tone: "a" | "b";
  value: (point: HistoryPoint) => number | null;
}

interface Props {
  title: string;
  history: History;
  series: Series[];
  format: (value: number | null) => string;
  /** Intervalo entre verificações: define a partir de quando um buraco é falta de dados. */
  intervalS: number;
}

const HEIGHT = 220;
const PAD = { top: 12, right: 12, bottom: 26, left: 66 };

export function Chart({ title, history, series, format, intervalS }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<HistoryPoint | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(280, entry.contentRect.width)));
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const { points, start, end, bucket_s: bucket } = history;
  const max = Math.max(0, ...points.flatMap((p) => series.map((s) => s.value(p) ?? 0)));
  const yTicks = ticks(max);
  const top = yTicks.at(-1) ?? 1;
  const x = (ts: number) => PAD.left + ((ts - start) / (end - start)) * (width - PAD.left - PAD.right);
  const y = (value: number) => HEIGHT - PAD.bottom - (value / top) * (HEIGHT - PAD.top - PAD.bottom);
  const maxGap = Math.max(bucket, intervalS) * 2.5;

  // Só a primeira série ganha preenchimento: duas áreas sobrepostas confundem a leitura.
  const areas = segments(points.map((p) => ({ ts: p.ts, value: series[0]!.value(p) })), maxGap)
    .filter((part) => part.length > 1)
    .map((part) => {
      const line = part.map((p) => `${x(p.ts).toFixed(1)} ${y(p.value).toFixed(1)}`).join("L");
      return `M${x(part[0]!.ts).toFixed(1)} ${y(0)}L${line}L${x(part.at(-1)!.ts).toFixed(1)} ${y(0)}Z`;
    });

  const span = end - start;
  const timeLabel = (ts: number) =>
    new Date(ts * 1000).toLocaleString(
      "pt-BR",
      span > 2 * 86400 ? { day: "2-digit", month: "2-digit" } : { hour: "2-digit", minute: "2-digit" },
    );
  const xCount = width < 520 ? 3 : 6;
  const xTicks = Array.from({ length: xCount + 1 }, (_, i) => start + (span * i) / xCount);

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    const ratio = (event.clientX - left - PAD.left) / (width - PAD.left - PAD.right);
    setActive(nearest(points, start + ratio * span) ?? null);
  };
  const key = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = active ? points.findIndex((p) => p.ts === active.ts) + step : points.length - 1;
    setActive(points[Math.min(points.length - 1, Math.max(0, index))] ?? null);
  };

  const text = (p: HistoryPoint, s: Series) => (p.loss === 1 ? "sem resposta" : format(s.value(p)));

  return (
    <figure className="chart">
      <figcaption>
        <h2>{title}</h2>
        {series.length > 1 && (
          <ul className="legend">
            {series.map((s) => (
              <li key={s.label}>
                <span className={`swatch tone-${s.tone}`} aria-hidden="true" />
                {s.label}
              </li>
            ))}
          </ul>
        )}
      </figcaption>
      <div className="chart-box" ref={box}>
        {points.length === 0 ? (
          <p className="empty">Ainda não há medições neste período.</p>
        ) : (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            tabIndex={0}
            aria-label={`${title}. Use as setas para percorrer os pontos.`}
            onPointerMove={move}
            onPointerDown={move}
            onPointerLeave={() => setActive(null)}
            onKeyDown={key}
            onBlur={() => setActive(null)}
          >
            {yTicks.map((tick) => (
              <g key={tick}>
                <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
                <text className="axis" x={PAD.left - 8} y={y(tick) + 4} textAnchor="end">
                  {format(tick)}
                </text>
              </g>
            ))}
            {xTicks.map((tick, i) => (
              <text
                className="axis"
                key={tick}
                x={x(tick)}
                y={HEIGHT - 6}
                textAnchor={i === 0 ? "start" : i === xCount ? "end" : "middle"}
              >
                {timeLabel(tick)}
              </text>
            ))}
            {points
              .filter((p) => p.loss > 0)
              .map((p) => (
                <rect
                  className="loss"
                  key={p.ts}
                  x={x(p.ts)}
                  y={PAD.top}
                  width={Math.max(2, x(p.ts + bucket) - x(p.ts))}
                  height={HEIGHT - PAD.top - PAD.bottom}
                  opacity={0.12 + p.loss * 0.22}
                />
              ))}
            {areas.map((d) => <path className="area" key={d} d={d} />)}
            {series.map((s) =>
              segments(points.map((p) => ({ ts: p.ts, value: s.value(p) })), maxGap).map((part) =>
                part.length === 1 ? (
                  <circle key={part[0]!.ts} className={`dot tone-${s.tone}`} cx={x(part[0]!.ts)} cy={y(part[0]!.value)} r={2.5} />
                ) : (
                  <polyline
                    key={`${s.label}-${part[0]!.ts}`}
                    className={`line tone-${s.tone}`}
                    points={part.map((p) => `${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")}
                  />
                ),
              ),
            )}
            {active && (
              <g>
                <line className="cursor" x1={x(active.ts)} x2={x(active.ts)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
                {series.map((s) => {
                  const value = s.value(active);
                  return value === null ? null : (
                    <circle key={s.label} className={`dot ring tone-${s.tone}`} cx={x(active.ts)} cy={y(value)} r={4.5} />
                  );
                })}
              </g>
            )}
          </svg>
        )}
        {active && (
          <div
            className="tooltip"
            role="status"
            style={x(active.ts) > width / 2 ? { right: width - x(active.ts) + 10 } : { left: x(active.ts) + 10 }}
          >
            <strong>{dateTime(active.ts)}</strong>
            {series.map((s) => (
              <span key={s.label}>
                {s.label}: {text(active, s)}
              </span>
            ))}
            {active.loss > 0 && active.loss < 1 && <span>{Math.round(active.loss * 100)}% das verificações falharam</span>}
          </div>
        )}
      </div>
      {points.length > 0 && (
        <details>
          <summary>Ver em tabela</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Horário</th>
                  {series.map((s) => (
                    <th scope="col" className="num" key={s.label}>{s.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {points.toReversed().map((p) => (
                  <tr key={p.ts}>
                    <td>{dateTime(p.ts)}</td>
                    {series.map((s) => (
                      <td className="num" key={s.label}>{text(p, s)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}
