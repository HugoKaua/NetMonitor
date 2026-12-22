import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { Device, Incident } from "./types";

/** Rota pelo # da URL: funciona no GitHub Pages, que não redireciona caminhos. */
export function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
}

/** Relógio em segundos, para textos como "há 5 min" andarem sozinhos. */
export function useNow(everyMs = 5000): number {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

export interface Network {
  devices: Device[] | null;
  incidents: Incident[];
  online: boolean;
  error: string;
  reload: () => void;
}

/** Carrega o estado atual pela API e mantém em dia com os eventos do WebSocket. */
export function useNetwork(): Network {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    Promise.all([api.devices(), api.incidents()]).then(
      ([d, i]) => {
        setDevices(d);
        setIncidents(i);
        setError("");
      },
      (reason: Error) => setError(reason.message),
    );
  }, []);

  useEffect(() => {
    reload();
    return api.subscribe(
      (event) => {
        if (event.type === "devices_changed") reload();
        else if (event.type === "device") {
          setDevices((list) =>
            list?.map((d) =>
              d.id === event.device.id ? { ...event.device, availability_24h: d.availability_24h } : d,
            ) ?? null,
          );
        } else {
          setIncidents((list) =>
            [event.incident, ...list.filter((i) => i.id !== event.incident.id)].sort(
              (a, b) => b.started_at - a.started_at,
            ),
          );
        }
      },
      (connected) => {
        setOnline(connected);
        if (connected) reload(); // busca o que mudou enquanto a conexão esteve fora
      },
    );
  }, [reload]);

  return { devices, incidents, online, error, reload };
}

export type Theme = "light" | "dark";

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem("theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      /* armazenamento bloqueado: segue o sistema */
    }
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      /* vale só nesta visita */
    }
  };
  return [theme, toggle];
}
