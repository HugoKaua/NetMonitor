import { ms, percent, STATUS_LABEL } from "../format";
import type { Device } from "../types";
import { PortArt } from "./PortArt";

function Port({ device }: { device: Device }) {
  const detail = device.status === "down" ? device.error : ms(device.latency_ms);
  return (
    <a
      className={`port port-${device.status}`}
      href={`#/dispositivo/${device.id}`}
      title={`${device.name} (${device.host}): ${STATUS_LABEL[device.status]}. ${detail}`}
    >
      <PortArt status={device.status} lastCheck={device.last_check} />
      <span className="port-name">{device.name}</span>
      <span className="visually-hidden">{STATUS_LABEL[device.status]}</span>
    </a>
  );
}

function average(values: (number | null | undefined)[]): number | null {
  const known = values.filter((v): v is number => typeof v === "number");
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
}

/** Cada local é um equipamento do rack; cada dispositivo, uma porta dele. */
export function Rack({ devices }: { devices: Device[] }) {
  const units = new Map<string, Device[]>();
  for (const device of devices) {
    const key = device.location || "Sem local";
    units.set(key, [...(units.get(key) ?? []), device]);
  }

  return (
    <div className="rack">
      {[...units].map(([location, list]) => {
        const down = list.filter((d) => d.status === "down").length;
        return (
          <section className="unit" key={location} aria-label={location}>
            <header>
              <h2>{location}</h2>
              <p className={down ? "unit-down" : undefined}>
                {down ? `${down} fora do ar` : list.length === 1 ? "1 dispositivo" : `${list.length} dispositivos`}
              </p>
            </header>
            <div className="ports">
              {list.map((device) => (
                <Port key={device.id} device={device} />
              ))}
            </div>
            <dl className="readout">
              <div><dt>Latência média</dt><dd>{ms(average(list.map((d) => d.latency_ms)))}</dd></div>
              <div><dt>Disponível em 24 h</dt><dd>{percent(average(list.map((d) => d.availability_24h)))}</dd></div>
            </dl>
          </section>
        );
      })}
    </div>
  );
}
