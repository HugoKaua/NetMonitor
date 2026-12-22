import { type FormEvent, type ReactNode, useState } from "react";
import { api } from "../api";
import { ApiError } from "../errors";
import { KIND_LABEL, METHOD_LABEL } from "../format";
import type { Device, DeviceInput, Kind, Method } from "../types";
import { Dialog } from "./Dialog";

interface Props {
  device?: Device;
  initialHost?: string;
  locations: string[];
  onClose: () => void;
  onSaved: () => void;
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error ? <em className="field-error">{error}</em> : hint && <small>{hint}</small>}
    </label>
  );
}

export function DeviceForm({ device, initialHost = "", locations, onClose, onSaved }: Props) {
  const [method, setMethod] = useState<Method>(device?.method ?? "ping");
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const optional = (name: string) => (text(name) ? Number(text(name)) : null);
    const input: DeviceInput = {
      name: text("name"),
      host: text("host"),
      kind: text("kind") as Kind,
      location: text("location"),
      method,
      port: method === "tcp" ? optional("port") : null,
      interval_s: Number(text("interval_s")),
      latency_warn_ms: Number(text("latency_warn_ms")),
      enabled: form.get("enabled") === "on",
      snmp_community: form.get("remove_snmp") === "on" ? "" : text("snmp_community") || null,
      snmp_if_index: optional("snmp_if_index"),
    };
    setSaving(true);
    try {
      await (device ? api.update(device.id, input) : api.create(input));
      onSaved();
      onClose();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason : new ApiError(0, "Não foi possível salvar."));
      setSaving(false);
    }
  }

  const fields = error?.fields ?? {};
  return (
    <Dialog title={device ? `Editar ${device.name}` : "Adicionar dispositivo"} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {error && <p className="alert" role="alert">{error.message}</p>}
        <Field label="Nome" error={fields.name}>
          <input name="name" required maxLength={80} defaultValue={device?.name} autoFocus />
        </Field>
        <Field label="IP ou nome do host" error={fields.host}>
          <input name="host" required maxLength={253} defaultValue={device?.host ?? initialHost} placeholder="192.168.0.1" autoCapitalize="none" spellCheck={false} />
        </Field>
        <div className="form-row">
          <Field label="Tipo">
            <select name="kind" defaultValue={device?.kind ?? "other"}>
              {Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Local" hint="Agrupa as portas no painel">
            <input name="location" maxLength={80} defaultValue={device?.location} list="locations" />
          </Field>
          <datalist id="locations">{locations.map((l) => <option key={l} value={l} />)}</datalist>
        </div>
        <div className="form-row">
          <Field label="Verificar por" error={fields.method}>
            <select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
              {Object.entries(METHOD_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          {method === "tcp" && (
            <Field label="Porta" error={fields.port}>
              <input name="port" type="number" min={1} max={65535} required defaultValue={device?.port ?? undefined} placeholder="443" />
            </Field>
          )}
        </div>
        <div className="form-row">
          <Field label="Intervalo (segundos)" error={fields.interval_s}>
            <input name="interval_s" type="number" min={5} max={3600} required defaultValue={device?.interval_s ?? 30} />
          </Field>
          <Field label="Lento acima de (ms)" error={fields.latency_warn_ms}>
            <input name="latency_warn_ms" type="number" min={1} max={10000} required defaultValue={device?.latency_warn_ms ?? 150} />
          </Field>
        </div>
        <fieldset>
          <legend>SNMP (opcional)</legend>
          <div className="form-row">
            <Field label="Community de leitura" hint={device?.has_snmp ? "Já configurada. Deixe vazio para manter." : "Libera tráfego, tempo ligado e toner"}>
              <input name="snmp_community" type="password" autoComplete="off" maxLength={80} />
            </Field>
            <Field label="Índice da interface" hint="Para medir o tráfego">
              <input name="snmp_if_index" type="number" min={1} defaultValue={device?.snmp_if_index ?? undefined} />
            </Field>
          </div>
          {device?.has_snmp && (
            <label className="check"><input type="checkbox" name="remove_snmp" /> Remover a community salva</label>
          )}
        </fieldset>
        <label className="check">
          <input type="checkbox" name="enabled" defaultChecked={device?.enabled ?? true} /> Monitorar este dispositivo
        </label>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={saving}>
            {saving ? "Salvando…" : device ? "Salvar alterações" : "Adicionar dispositivo"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
