import { dateTime, duration } from "../format";
import type { Incident } from "../types";

export function IncidentList({ incidents, now, showDevice = true }: { incidents: Incident[]; now: number; showDevice?: boolean }) {
  return (
    <div className="table-scroll">
      <table className="incidents">
        <thead>
          <tr>
            {showDevice && <th scope="col">Dispositivo</th>}
            <th scope="col">Situação</th>
            <th scope="col">Começou</th>
            <th scope="col">Duração</th>
            <th scope="col">Motivo</th>
          </tr>
        </thead>
        <tbody>
          {incidents.map((i) => (
            <tr key={i.id}>
              {showDevice && <td><a href={`#/dispositivo/${i.device_id}`}>{i.device_name}</a></td>}
              <td>
                <span className={`status status-${i.ended_at ? "up" : "down"}`}>
                  <span className="status-dot" aria-hidden="true" />
                  {i.ended_at ? "Resolvido" : "Em andamento"}
                </span>
              </td>
              <td>{dateTime(i.started_at)}</td>
              <td>{duration((i.ended_at ?? now) - i.started_at)}</td>
              <td>{i.cause}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
