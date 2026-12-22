import type { Device, Kind, Method, Status } from "./types";

export const KIND_LABEL: Record<Kind, string> = {
  router: "Roteador", switch: "Switch", ap: "Ponto de acesso", server: "Servidor",
  printer: "Impressora", camera: "Câmera", other: "Outro",
};
export const METHOD_LABEL: Record<Method, string> = { ping: "Ping", tcp: "Porta TCP", snmp: "SNMP" };
export const STATUS_LABEL: Record<Status, string> = {
  up: "No ar", slow: "Lento", down: "Fora do ar", paused: "Pausado", unknown: "Aguardando",
};

const number = (value: number, digits: number) =>
  value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const ms = (value: number | null) =>
  value === null ? "–" : `${number(value, value > 0 && value < 10 ? 1 : 0)} ms`;

export function bps(value: number | null): string {
  if (value === null) return "–";
  if (value === 0) return "0";
  if (value >= 1e9) return `${number(value / 1e9, 1)} Gb/s`;
  if (value >= 1e6) return `${number(value / 1e6, value < 1e7 ? 1 : 0)} Mb/s`;
  return `${number(value / 1e3, 0)} kb/s`;
}

export function percent(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  // Nunca arredonda uma queda para "100%".
  return value === 100 ? "100%" : `${number(Math.min(value, 99.99), 2)}%`;
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return `${Math.floor(hours / 24)} dias`;
}

export const dateTime = (ts: number) =>
  new Date(ts * 1000).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Quem precisa de atenção aparece primeiro. */
const SEVERITY: Record<Status, number> = { down: 0, slow: 1, unknown: 2, up: 3, paused: 4 };
export const bySeverity = (a: Device, b: Device) =>
  SEVERITY[a.status] - SEVERITY[b.status] || a.name.localeCompare(b.name, "pt-BR");
