import { useState } from "react";
import { DeviceForm } from "../components/DeviceForm";
import { Discovery } from "../components/Discovery";
import { KindIcon } from "../components/KindIcon";
import { Rack } from "../components/Rack";
import { Sparkline } from "../components/Sparkline";
import { Status } from "../components/Status";
import { Timeline } from "../components/Timeline";
import { bps, bySeverity, duration, KIND_LABEL, ms, percent } from "../format";
import type { Device, Incident } from "../types";

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

interface Props {
  devices: Device[];
  incidents: Incident[];
  now: number;
  reload: () => void;
}

export function Dashboard({ devices, incidents, now, reload }: Props) {
  const [query, setQuery] = useState("");
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [dialog, setDialog] = useState<"add" | "discover" | null>(null);
  const [host, setHost] = useState("");

  const monitored = devices.filter((d) => d.enabled);
  const up = monitored.filter((d) => d.status === "up" || d.status === "slow");
  const down = monitored.filter((d) => d.status === "down");
  const slow = monitored.filter((d) => d.status === "slow");
  const lowSupplies = monitored.flatMap((d) => d.supplies.filter((s) => s.percent <= 10).map((s) => ({ ...s, device: d })));
  const calm = !down.length && !slow.length && !lowSupplies.length;

  const shown = devices
    .filter((d) => !onlyProblems || d.status === "down" || d.status === "slow")
    .filter((d) => normalize(`${d.name} ${d.host} ${d.location} ${KIND_LABEL[d.kind]}`).includes(normalize(query)))
    .sort(bySeverity);
  const locations = [...new Set(devices.map((d) => d.location).filter(Boolean))];

  const actions = (
    <div className="actions">
      <button type="button" onClick={() => setDialog("discover")}>Buscar na rede</button>
      <button type="button" className="primary" onClick={() => { setHost(""); setDialog("add"); }}>Adicionar dispositivo</button>
    </div>
  );

  return (
    <>
      {devices.length === 0 ? (
        <section className="welcome">
          <h1>Nenhum dispositivo ainda</h1>
          <p>Busque na rede para encontrar o que está ligado ou adicione um endereço que você já conhece.</p>
          {actions}
        </section>
      ) : (
        <>
          <div className="summary">
            <div>
              <h1>{up.length} de {monitored.length} no ar</h1>
              <ul className="attention">
                {down.map((d) => (
                  <li key={d.id} className="is-down"><a href={`#/dispositivo/${d.id}`}>{d.name}</a> está fora do ar{d.since ? ` há ${duration(now - d.since)}` : ""}.</li>
                ))}
                {slow.map((d) => (
                  <li key={d.id} className="is-slow"><a href={`#/dispositivo/${d.id}`}>{d.name}</a> está lento: {ms(d.latency_ms)}.</li>
                ))}
                {lowSupplies.map((s) => (
                  <li key={`${s.device.id}-${s.name}`} className="is-slow"><a href={`#/dispositivo/${s.device.id}`}>{s.device.name}</a> está com {s.name.toLowerCase()} em {s.percent}%.</li>
                ))}
                {calm && <li>Tudo respondendo dentro do esperado.</li>}
              </ul>
            </div>
            {actions}
          </div>
          <Rack devices={devices} />
          <Timeline incidents={incidents} total={devices.length} now={now} />
          <section className="panel">
            <div className="panel-head">
              <h2>Dispositivos</h2>
              <label className="check"><input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> Só com problema</label>
              <input type="search" aria-label="Buscar dispositivo" placeholder="Nome, IP ou local" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            {shown.length === 0 ? (
              <p className="empty">Nenhum dispositivo com esse filtro. <button type="button" className="quiet" onClick={() => { setQuery(""); setOnlyProblems(false); }}>Limpar filtro</button></p>
            ) : (
              <div className="table-scroll">
                <table className="devices">
                  <thead>
                    <tr>
                      <th scope="col">Dispositivo</th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="num">Latência</th>
                      <th scope="col">Últimas 30</th>
                      <th scope="col" className="num">Disponível em 24 h</th>
                      <th scope="col" className="num">Entrada</th>
                      <th scope="col" className="num">Saída</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <div className="cell-name">
                            <KindIcon kind={d.kind} />
                            <span><a href={`#/dispositivo/${d.id}`}>{d.name}</a><small>{d.host}{d.port ? `:${d.port}` : ""}</small></span>
                          </div>
                        </td>
                        <td className="cell-status"><Status value={d.status} /></td>
                        <td className="num cell-latency">{ms(d.latency_ms)}</td>
                        <td className="cell-spark"><Sparkline values={d.recent} /></td>
                        <td className="num cell-extra">{percent(d.availability_24h)}</td>
                        <td className="num cell-extra">{bps(d.in_bps)}</td>
                        <td className="num cell-extra">{bps(d.out_bps)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {dialog === "add" && <DeviceForm initialHost={host} locations={locations} onClose={() => setDialog(null)} onSaved={reload} />}
      {dialog === "discover" && <Discovery onClose={() => setDialog(null)} onPick={(picked) => { setHost(picked); setDialog("add"); }} />}
    </>
  );
}
