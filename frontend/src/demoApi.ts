/**
 * Demonstração sem servidor, usada no GitHub Pages: a mesma interface da API,
 * respondida por uma rede simulada dentro do navegador. Nada é salvo nem enviado.
 */
import { ApiError } from "./errors";
import type { Api, Device, DeviceInput, History, Incident, Kind, LiveEvent, Method, Range } from "./types";

type Row = [string, string, Kind, string, Method, number | null, number, number];

// nome, host, tipo, local, método, porta, latência base (ms), tráfego base (Mbps)
const NETWORK: Row[] = [
  ["Roteador principal", "10.20.0.1", "router", "Sala técnica", "ping", null, 2, 240],
  ["Firewall", "10.20.0.2", "router", "Sala técnica", "tcp", 443, 3, 210],
  ["Switch core", "10.20.0.10", "switch", "Sala técnica", "snmp", null, 1, 310],
  ["Servidor de arquivos", "10.20.0.20", "server", "Sala técnica", "tcp", 445, 2, 85],
  ["Servidor de backup", "10.20.0.21", "server", "Sala técnica", "ping", null, 3, 40],
  ["Switch recepção", "10.20.1.10", "switch", "Recepção", "snmp", null, 2, 28],
  ["Wi-Fi recepção", "10.20.1.30", "ap", "Recepção", "ping", null, 6, 0],
  ["Impressora recepção", "10.20.1.50", "printer", "Recepção", "ping", null, 9, 0],
  ["Switch escritório", "10.20.2.10", "switch", "Escritório", "snmp", null, 2, 64],
  ["Wi-Fi escritório", "10.20.2.30", "ap", "Escritório", "ping", null, 7, 0],
  ["Impressora escritório", "10.20.2.50", "printer", "Escritório", "ping", null, 11, 0],
  ["Switch depósito", "10.20.3.10", "switch", "Depósito", "snmp", null, 4, 18],
  ["Wi-Fi depósito", "10.20.3.30", "ap", "Depósito", "ping", null, 130, 0],
  ["Câmera doca 1", "10.20.3.41", "camera", "Depósito", "ping", null, 14, 0],
  ["Câmera doca 2", "10.20.3.42", "camera", "Depósito", "ping", null, 15, 0],
];
const ALWAYS_DOWN = "10.20.3.42";
const SUPPLIES: Record<string, Device["supplies"]> = {
  "10.20.1.50": [{ name: "Toner preto", percent: 64 }],
  "10.20.2.50": [
    { name: "Toner preto", percent: 9 },
    { name: "Cilindro", percent: 71 },
  ],
};
const RANGES: Record<Range, [number, number]> = {
  "1h": [3600, 60],
  "24h": [86400, 900],
  "7d": [604800, 7200],
  "30d": [2592000, 28800],
};
const CHECK_EVERY_S = 6;

const CAUSE: Record<Method, string> = {
  ping: "Sem resposta ao ping",
  tcp: "Porta não respondeu",
  snmp: "Sem resposta SNMP",
};

const nowS = () => Math.floor(Date.now() / 1000);

/** Ruído repetível: o mesmo instante sempre dá o mesmo valor, então o gráfico não muda ao reabrir. */
export function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function dayFactor(ts: number): number {
  const d = new Date(ts * 1000);
  const hour = d.getHours() + d.getMinutes() / 60;
  return 0.35 + 0.65 * (Math.cos(((hour - 14) / 24) * 2 * Math.PI) * 0.5 + 0.5);
}

export function createDemoApi(): Api {
  const profile = new Map(NETWORK.map((r) => [r[1], { base: r[6], mbps: r[7] }]));
  const devices = new Map<number, Device>();
  const fails = new Map<number, number>(); // id -> verificações que ainda vão falhar
  let incidents: Incident[] = [];
  const listeners = new Set<(event: LiveEvent) => void>();
  const booted = nowS() - 41 * 86400;
  let nextId = 1;
  let nextIncident = 1;

  const emit = (event: LiveEvent) => listeners.forEach((listener) => listener(structuredClone(event)));

  const latencyAt = (device: Device, ts: number) => {
    const base = profile.get(device.host)?.base ?? 12;
    const spike = noise(ts + device.id * 7) < 0.02 ? 2 + noise(ts) * 3 : 1;
    const value = base * (0.8 + 0.5 * dayFactor(ts)) * (0.8 + noise(ts * 1.7 + device.id) * 0.45) * spike;
    return Math.round(Math.max(0.3, value) * 100) / 100;
  };
  const trafficAt = (device: Device, ts: number) => {
    const mbps = profile.get(device.host)?.mbps ?? 0;
    return mbps ? mbps * 1e6 * dayFactor(ts) * (0.75 + noise(ts * 0.9 + device.id * 3) * 0.5) : null;
  };
  const wasDown = (id: number, ts: number) =>
    incidents.some((i) => i.device_id === id && i.started_at <= ts && ts < (i.ended_at ?? Infinity));
  const byStart = (a: Incident, b: Incident) => b.started_at - a.started_at;

  function add(input: Omit<DeviceInput, "snmp_community">, hasSnmp: boolean): Device {
    const device: Device = {
      ...input,
      id: nextId++,
      has_snmp: hasSnmp,
      status: "unknown",
      since: null,
      last_check: null,
      latency_ms: null,
      error: "",
      in_bps: null,
      out_bps: null,
      sys_name: null,
      uptime_s: null,
      supplies: [],
      recent: [],
      availability_24h: null,
    };
    devices.set(device.id, device);
    return device;
  }

  function runCheck(device: Device): void {
    const ts = nowS();
    const failing = device.host === ALWAYS_DOWN || (fails.get(device.id) ?? 0) > 0;
    if (failing) fails.set(device.id, (fails.get(device.id) ?? 0) - 1);
    device.last_check = ts;
    device.recent = [...device.recent, failing ? null : latencyAt(device, ts)].slice(-30);

    if (failing) {
      device.latency_ms = device.in_bps = device.out_bps = null;
      device.error = CAUSE[device.method];
      const lastThree = device.recent.slice(-3);
      if (device.status !== "down" && lastThree.length === 3 && lastThree.every((v) => v === null)) {
        device.status = "down";
        device.since = ts - 2 * CHECK_EVERY_S;
        const incident: Incident = {
          id: nextIncident++,
          device_id: device.id,
          device_name: device.name,
          started_at: device.since,
          ended_at: null,
          cause: device.error,
        };
        incidents.push(incident);
        emit({ type: "incident", incident });
      }
    } else {
      const latency = device.recent.at(-1) ?? 0;
      const status = latency > device.latency_warn_ms ? "slow" : "up";
      if (device.status === "down") {
        const open = incidents.find((i) => i.device_id === device.id && i.ended_at === null);
        if (open) {
          open.ended_at = ts;
          emit({ type: "incident", incident: open });
        }
      }
      if (device.status !== status) {
        device.status = status;
        device.since = ts;
      }
      device.latency_ms = latency;
      device.error = "";
      if (device.has_snmp) {
        device.in_bps = trafficAt(device, ts);
        device.out_bps = device.in_bps === null ? null : device.in_bps * 0.38;
        device.sys_name = device.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "").replace(/ /g, "-");
        device.uptime_s = ts - booted;
        device.supplies = SUPPLIES[device.host] ?? [];
      }
    }
    emit({ type: "device", device });
  }

  // Estado inicial: um dia de histórico, com quedas já resolvidas e uma em andamento.
  const start = nowS();
  for (const [name, host, kind, location, method, port, , mbps] of NETWORK) {
    const snmp = method === "snmp" || kind === "printer" || mbps > 0;
    const device = add(
      { name, host, kind, location, method, port, interval_s: CHECK_EVERY_S, latency_warn_ms: 100, enabled: true,
        snmp_if_index: mbps ? 1 : null },
      snmp,
    );
    const base = { device_id: device.id, device_name: name, cause: CAUSE[method] };
    if (host === ALWAYS_DOWN) {
      incidents.push({ ...base, id: nextIncident++, started_at: start - 47 * 60, ended_at: null });
      device.status = "down";
      device.since = start - 47 * 60;
    } else if (noise(device.id * 5) < 0.45) {
      const from = start - Math.floor(2 + noise(device.id) * 20) * 3600 - Math.floor(noise(device.id * 3) * 3000);
      const minutes = 4 + Math.floor(noise(device.id * 2) * 31);
      incidents.push({ ...base, id: nextIncident++, started_at: from, ended_at: from + minutes * 60 });
      device.since = from + minutes * 60;
    } else device.since = booted;
    if (host !== ALWAYS_DOWN) device.status = "up";
    for (let i = 30; i > 0; i--) {
      const ts = start - i * CHECK_EVERY_S;
      device.recent.push(wasDown(device.id, ts) ? null : latencyAt(device, ts));
    }
    runCheck(device);
  }

  let ticking = false;
  function tick() {
    if (ticking) return;
    ticking = true;
    let turn = 0;
    // Espalha as verificações no tempo, como o servidor faz.
    setInterval(() => {
      const active = [...devices.values()].filter((d) => d.enabled);
      const device = active[turn++ % Math.max(1, active.length)];
      if (!device) return;
      if (Math.random() < 0.006 && device.host !== ALWAYS_DOWN) fails.set(device.id, 6);
      runCheck(device);
    }, 400);
  }

  const find = (id: number) => {
    const device = devices.get(id);
    if (!device) throw new ApiError(404, "Dispositivo não encontrado");
    return device;
  };
  const reply = async <T>(value: T, delay = 120): Promise<T> => {
    await new Promise((done) => setTimeout(done, delay));
    return structuredClone(value);
  };
  const session = { username: "visitante", demo: true };

  return {
    me: () => reply(session),
    login: () => reply(session),
    logout: async () => {},

    devices: () => {
      const since = nowS() - 86400;
      for (const device of devices.values()) {
        const downtime = incidents
          .filter((i) => i.device_id === device.id && (i.ended_at ?? Infinity) > since)
          .reduce((sum, i) => sum + (i.ended_at ?? nowS()) - Math.max(i.started_at, since), 0);
        device.availability_24h = device.last_check ? 100 - (downtime / 86400) * 100 : null;
      }
      const list = [...devices.values()];
      return reply(list.sort((a, b) => a.location.localeCompare(b.location) || a.name.localeCompare(b.name)));
    },

    async create({ snmp_community, ...input }) {
      const device = add(input, Boolean(snmp_community));
      if (device.enabled) runCheck(device);
      else device.status = "paused";
      emit({ type: "devices_changed" });
      return reply(device);
    },

    async update(id, { snmp_community, ...input }) {
      const device = find(id);
      Object.assign(device, input);
      if (snmp_community !== null) device.has_snmp = snmp_community !== "";
      if (!device.enabled) device.status = "paused";
      else if (device.status === "paused") device.status = "unknown";
      emit({ type: "devices_changed" });
      return reply(device);
    },

    async remove(id) {
      find(id);
      devices.delete(id);
      incidents = incidents.filter((i) => i.device_id !== id);
      emit({ type: "devices_changed" });
    },

    async check(id) {
      const device = find(id);
      runCheck(device);
      return reply(device, 400);
    },

    async history(id, range) {
      const device = find(id);
      const [span, bucket] = RANGES[range];
      const end = nowS();
      const from = Math.floor((end - span) / bucket) * bucket;
      const points: History["points"] = [];
      let failed = 0;
      for (let ts = from; ts <= end; ts += bucket) {
        const samples = Array.from({ length: 6 }, (_, k) => ts + (k * bucket) / 6).filter((t) => t <= end);
        const alive = samples.filter((t) => !wasDown(id, t));
        const latencies = alive.map((t) => latencyAt(device, t));
        const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
        const traffic = device.has_snmp && alive.length ? trafficAt(device, ts) : null;
        const loss = 1 - alive.length / samples.length;
        failed += loss;
        points.push({
          ts,
          avg_ms: alive.length ? mean(latencies) : null,
          max_ms: alive.length ? Math.max(...latencies) : null,
          loss,
          in_bps: traffic,
          out_bps: traffic === null ? null : traffic * 0.38,
        });
      }
      return reply({
        start: from, end, bucket_s: bucket, availability: 100 - (failed / points.length) * 100, points,
      });
    },

    incidents: (id) => reply(incidents.filter((i) => id === undefined || i.device_id === id).sort(byStart)),

    async discover(cidr) {
      const match = /^(10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.(\d{1,3})(?:\.\d{1,3})?\/(2[4-9]|30)$/.exec(cidr.trim());
      const prefix = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\./.exec(cidr.trim())?.[1];
      if (!match || !prefix) throw new ApiError(422, "Informe uma rede privada de até 256 endereços, como 192.168.0.0/24");
      const known = new Set([...devices.values()].map((d) => d.host));
      const found = [1, 14, 37, 52, 80].map((last) => ({
        host: `${prefix}.${last}`,
        name: null,
        latency_ms: Math.round((1 + noise(last) * 18) * 10) / 10,
        already_added: known.has(`${prefix}.${last}`),
      }));
      return reply(found, 1200);
    },

    subscribe(onEvent, onConnection) {
      listeners.add(onEvent);
      onConnection(true);
      tick();
      return () => listeners.delete(onEvent);
    },
  };
}
