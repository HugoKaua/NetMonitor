export type Kind = "router" | "switch" | "ap" | "server" | "printer" | "camera" | "other";
export type Method = "ping" | "tcp" | "snmp";
export type Status = "up" | "slow" | "down" | "paused" | "unknown";
export type Range = "1h" | "24h" | "7d" | "30d";

export interface Device {
  id: number;
  name: string;
  host: string;
  kind: Kind;
  location: string;
  method: Method;
  port: number | null;
  interval_s: number;
  latency_warn_ms: number;
  enabled: boolean;
  has_snmp: boolean;
  snmp_if_index: number | null;
  status: Status;
  since: number | null;
  last_check: number | null;
  latency_ms: number | null;
  error: string;
  in_bps: number | null;
  out_bps: number | null;
  sys_name: string | null;
  uptime_s: number | null;
  supplies: { name: string; percent: number }[];
  recent: (number | null)[];
  /** Só vem na listagem; os eventos ao vivo não recalculam. */
  availability_24h?: number | null;
}

export interface DeviceInput {
  name: string;
  host: string;
  kind: Kind;
  location: string;
  method: Method;
  port: number | null;
  interval_s: number;
  latency_warn_ms: number;
  enabled: boolean;
  /** null mantém a community salva; "" remove. */
  snmp_community: string | null;
  snmp_if_index: number | null;
}

export interface HistoryPoint {
  ts: number;
  avg_ms: number | null;
  max_ms: number | null;
  loss: number;
  in_bps: number | null;
  out_bps: number | null;
}

export interface History {
  start: number;
  end: number;
  bucket_s: number;
  availability: number | null;
  points: HistoryPoint[];
}

export interface Incident {
  id: number;
  device_id: number;
  device_name: string;
  started_at: number;
  ended_at: number | null;
  cause: string;
}

export interface Discovered {
  host: string;
  name: string | null;
  latency_ms: number | null;
  already_added: boolean;
}

export interface Session {
  username: string;
  demo: boolean;
}

export type LiveEvent =
  | { type: "device"; device: Device }
  | { type: "incident"; incident: Incident }
  | { type: "devices_changed" };

export interface Api {
  me(): Promise<Session>;
  login(username: string, password: string): Promise<Session>;
  logout(): Promise<void>;
  devices(): Promise<Device[]>;
  create(input: DeviceInput): Promise<Device>;
  update(id: number, input: DeviceInput): Promise<Device>;
  remove(id: number): Promise<void>;
  check(id: number): Promise<Device>;
  history(id: number, range: Range): Promise<History>;
  incidents(deviceId?: number): Promise<Incident[]>;
  discover(cidr: string): Promise<Discovered[]>;
  /** Eventos ao vivo. Devolve a função que encerra a conexão. */
  subscribe(onEvent: (event: LiveEvent) => void, onConnection: (online: boolean) => void): () => void;
}
