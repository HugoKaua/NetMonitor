import { dateTime, duration } from "../format";
import { outages } from "../timeline";
import type { Incident } from "../types";

const DAY = 86400;

export function Timeline({ incidents, total, now }: { incidents: Incident[]; total: number; now: number }) {
  const from = now - DAY;
  const rows = outages(incidents, from, now);
  const calm = total - rows.length;
  const hour = (ts: number) => new Date(ts * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Quedas nas últimas 24 horas</h2>
        {rows.length > 0 && calm > 0 && (
          <p className="muted">{calm === 1 ? "1 dispositivo sem quedas" : `${calm} dispositivos sem quedas`}</p>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="empty">Nenhuma queda no período.</p>
      ) : (
        <div className="timeline">
          <ul>
            {rows.map((row) => (
              <li key={row.deviceId}>
                <a href={`#/dispositivo/${row.deviceId}`}>{row.name}</a>
                <span className="track">
                  {row.blocks.map(({ id, left, width, incident }) => (
                    <span
                      key={id}
                      className={`outage ${incident.ended_at ? "" : "is-open"}`}
                      style={{ left: `${left * 100}%`, width: `${width * 100}%` }}
                      title={`${dateTime(incident.started_at)}: ${incident.cause}, ${duration((incident.ended_at ?? now) - incident.started_at)}`}
                    />
                  ))}
                </span>
                <span className="num">{duration(row.downtime)}</span>
              </li>
            ))}
          </ul>
          <div className="timeline-axis" aria-hidden="true">
            {[0, 0.25, 0.5, 0.75].map((part) => <span key={part}>{hour(from + part * DAY)}</span>)}
            <span>agora</span>
          </div>
        </div>
      )}
    </section>
  );
}
