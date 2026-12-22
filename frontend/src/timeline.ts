import type { Incident } from "./types";

export interface OutageRow {
  deviceId: number;
  name: string;
  /** Posição e largura de 0 a 1 dentro da janela. */
  blocks: { id: number; left: number; width: number; incident: Incident }[];
  downtime: number;
}

/** Agrupa as quedas por dispositivo, cortando o que ficou fora da janela. Pior primeiro. */
export function outages(incidents: Incident[], from: number, to: number): OutageRow[] {
  const rows = new Map<number, OutageRow>();
  for (const incident of incidents) {
    const start = Math.max(incident.started_at, from);
    const end = Math.min(incident.ended_at ?? to, to);
    if (end <= start) continue;
    const row = rows.get(incident.device_id) ?? {
      deviceId: incident.device_id,
      name: incident.device_name,
      blocks: [],
      downtime: 0,
    };
    row.blocks.push({ id: incident.id, left: (start - from) / (to - from), width: (end - start) / (to - from), incident });
    row.downtime += end - start;
    rows.set(incident.device_id, row);
  }
  return [...rows.values()].sort((a, b) => b.downtime - a.downtime);
}
