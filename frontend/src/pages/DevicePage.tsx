import { useEffect, useState } from "react";
import { api } from "../api";
import { Chart } from "../components/Chart";
import { DeviceForm } from "../components/DeviceForm";
import { Dialog } from "../components/Dialog";
import { IncidentList } from "../components/IncidentList";
import { PortArt } from "../components/PortArt";
import { Status } from "../components/Status";
import { bps, duration, KIND_LABEL, METHOD_LABEL, ms, percent } from "../format";
import type { Device, History, Incident, Range } from "../types";

const RANGES: [Range, string][] = [["1h", "1 hora"], ["24h", "24 horas"], ["7d", "7 dias"], ["30d", "30 dias"]];

interface Props {
  device: Device;
  incidents: Incident[];
  locations: string[];
  now: number;
  reload: () => void;
}

export function DevicePage({ device, incidents, locations, now, reload }: Props) {
  const [range, setRange] = useState<Range>("24h");
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const minute = Math.floor(now / 60); // atualiza o gráfico uma vez por minuto

  useEffect(() => {
    let current = true; // ignora a resposta antiga se o período mudar no meio
    api.history(device.id, range).then(
      (data) => {
        if (!current) return;
        setHistory(data);
        setError("");
      },
      (reason: Error) => current && setError(reason.message),
    );
    return () => {
      current = false;
    };
  }, [device.id, range, minute]);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError("");
      return true;
    } catch (reason) {
      setError((reason as Error).message);
      return false;
    }
  }

  const facts: [string, string][] = [
    ["Endereço", device.host + (device.port ? `:${device.port}` : "")],
    ["Tipo", KIND_LABEL[device.kind]],
    ["Local", device.location || "–"],
    ["Verificação", `${METHOD_LABEL[device.method]} a cada ${duration(device.interval_s)}`],
    ["Última verificação", device.last_check ? `há ${duration(now - device.last_check)}` : "–"],
  ];
  if (device.sys_name) facts.push(["Nome no SNMP", device.sys_name]);
  if (device.uptime_s !== null) facts.push(["Ligado há", duration(device.uptime_s)]);

  const hasTraffic = history?.points.some((p) => p.in_bps !== null || p.out_bps !== null);

  return (
    <>
      <a href="#/" className="back">Voltar ao painel</a>
      <div className="summary">
        <div className="device-title">
          <PortArt status={device.status} lastCheck={device.last_check} />
          <div>
            <h1>{device.name}</h1>
            <p className="device-state">
              <Status value={device.status} />
              {device.since && device.enabled && <span>há {duration(now - device.since)}</span>}
              {device.status === "down" ? <span>{device.error}</span> : device.latency_ms !== null && <span>{ms(device.latency_ms)}</span>}
            </p>
          </div>
        </div>
        <div className="actions">
          <button type="button" className="danger" onClick={() => setDialog("delete")}>Excluir</button>
          <button type="button" onClick={() => setDialog("edit")}>Editar</button>
          <button type="button" className="primary" disabled={checking || !device.enabled} onClick={async () => {
            setChecking(true);
            await run(() => api.check(device.id));
            setChecking(false);
          }}>{checking ? "Verificando…" : "Verificar agora"}</button>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}

      <div className="device-layout">
        <section className="panel">
          <div className="panel-head">
            <div className="segmented" role="group" aria-label="Período">
              {RANGES.map(([value, label]) => (
                <button type="button" key={value} aria-pressed={range === value} onClick={() => setRange(value)}>{label}</button>
              ))}
            </div>
            {history && <p className="muted">Disponível {percent(history.availability)} do período</p>}
          </div>
          {history ? (
            <>
              <Chart title="Latência" history={history} intervalS={device.interval_s} format={ms}
                series={[{ label: "Média", tone: "a", value: (p) => p.avg_ms }]} />
              {hasTraffic && (
                <Chart title="Tráfego" history={history} intervalS={device.interval_s} format={bps}
                  series={[
                    { label: "Entrada", tone: "a", value: (p) => p.in_bps },
                    { label: "Saída", tone: "b", value: (p) => p.out_bps },
                  ]} />
              )}
              <p className="muted note">As faixas vermelhas marcam verificações sem resposta.</p>
            </>
          ) : <p className="empty">Carregando histórico…</p>}
        </section>

        <aside>
          <section className="panel">
            <h2>Detalhes</h2>
            <dl className="facts">
              {facts.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
            </dl>
          </section>
          {device.supplies.length > 0 && (
            <section className="panel">
              <h2>Suprimentos</h2>
              {device.supplies.map((s) => (
                <div className="supply" key={s.name}>
                  <span id={`supply-${s.name}`}>{s.name}</span><strong>{s.percent}%</strong>
                  <meter min={0} max={100} low={11} optimum={100} value={s.percent} aria-labelledby={`supply-${s.name}`} />
                </div>
              ))}
            </section>
          )}
        </aside>
      </div>

      <section className="panel">
        <h2>Quedas</h2>
        {incidents.length ? <IncidentList incidents={incidents} now={now} showDevice={false} /> : <p className="empty">Nenhuma queda registrada.</p>}
      </section>

      {dialog === "edit" && <DeviceForm device={device} locations={locations} onClose={() => setDialog(null)} onSaved={reload} />}
      {dialog === "delete" && (
        <Dialog title={`Excluir ${device.name}?`} onClose={() => setDialog(null)}>
          <p>O histórico de medições e as quedas deste dispositivo também serão apagados. Não dá para desfazer.</p>
          <div className="form-actions">
            <button type="button" onClick={() => setDialog(null)}>Manter</button>
            <button type="button" className="danger solid" onClick={async () => {
              if (await run(() => api.remove(device.id))) location.hash = "#/";
              else setDialog(null);
            }}>Excluir dispositivo</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
