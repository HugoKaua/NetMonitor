import { useEffect, useRef } from "react";
import { ms, STATUS_LABEL } from "../format";
import type { Device } from "../types";

/** Uma porta: com cabo quando o dispositivo responde, vazia quando caiu ou está pausado. */
function Port({ device }: { device: Device }) {
  const activity = useRef<SVGRectElement>(null);
  const plugged = device.status === "up" || device.status === "slow";

  useEffect(() => {
    // O LED da direita pisca a cada verificação, como o de atividade de um switch.
    if (!device.last_check || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    activity.current?.animate([{ opacity: 1 }, { opacity: 0.15 }], { duration: 900, easing: "ease-out" });
  }, [device.last_check]);

  const detail = device.status === "down" ? device.error : ms(device.latency_ms);
  return (
    <a
      className={`port port-${device.status}`}
      href={`#/dispositivo/${device.id}`}
      title={`${device.name} (${device.host}): ${STATUS_LABEL[device.status]}. ${detail}`}
    >
      <svg viewBox="0 0 60 50" aria-hidden="true">
        <rect className="jack-frame" x="1" y="1" width="58" height="48" rx="3" />
        <rect className="led-link" x="6" y="5" width="13" height="5" rx="1" />
        <rect ref={activity} className="led-activity" x="41" y="5" width="13" height="5" rx="1" />
        <path className="jack-hole" d="M8 14h44v24h-9v6H17v-6H8z" />
        {plugged ? (
          <g>
            <path className="plug" d="M12 16h36v20H12z" />
            <path className="cable" d="M23 26h14v24H23z" />
            <path className="plug-pins" d="M16 17v5M20 17v5M24 17v5M28 17v5M32 17v5M36 17v5M40 17v5M44 17v5" />
          </g>
        ) : (
          <path className="jack-pins" d="M14 15v7M18.5 15v7M23 15v7M27.5 15v7M32 15v7M36.5 15v7M41 15v7M45.5 15v7" />
        )}
      </svg>
      <span className="port-name">{device.name}</span>
      <span className="visually-hidden">{STATUS_LABEL[device.status]}</span>
    </a>
  );
}

export function Rack({ devices }: { devices: Device[] }) {
  const units = new Map<string, Device[]>();
  for (const device of devices) {
    const key = device.location || "Sem local";
    units.set(key, [...(units.get(key) ?? []), device]);
  }
  const problem = (list: Device[]) => list.filter((d) => d.status === "down").length;

  return (
    <div className="rack">
      {[...units].map(([location, list]) => (
        <section className="unit" key={location} aria-label={location}>
          <header>
            <h2>{location}</h2>
            <span>
              {problem(list) ? `${problem(list)} de ${list.length} fora do ar` : `${list.length} no total`}
            </span>
          </header>
          <div className="ports">
            {list.map((device) => (
              <Port key={device.id} device={device} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
