import { ApiError, toApiError } from "./errors";
import type { Api, LiveEvent } from "./types";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Sem conexão com o servidor. Confira se ele está rodando.");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== "/login" && path !== "/me") {
      window.dispatchEvent(new Event("session-expired"));
    }
    throw toApiError(response.status, data?.detail);
  }
  return data as T;
}

const httpApi: Api = {
  me: () => call("GET", "/me"),
  login: (username, password) => call("POST", "/login", { username, password }),
  logout: () => call("POST", "/logout"),
  devices: () => call("GET", "/devices"),
  create: (input) => call("POST", "/devices", input),
  update: (id, input) => call("PUT", `/devices/${id}`, input),
  remove: (id) => call("DELETE", `/devices/${id}`),
  check: (id) => call("POST", `/devices/${id}/check`),
  history: (id, range) => call("GET", `/devices/${id}/history?range=${range}`),
  incidents: (id) => call("GET", id === undefined ? "/incidents" : `/incidents?device_id=${id}`),
  discover: (cidr) => call("POST", "/discovery", { cidr }),

  subscribe(onEvent, onConnection) {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let closed = false;

    const connect = () => {
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${scheme}://${location.host}/api/ws`);
      socket.onopen = () => {
        attempts = 0;
        onConnection(true);
      };
      socket.onmessage = (message) => onEvent(JSON.parse(message.data) as LiveEvent);
      socket.onclose = () => {
        if (closed) return;
        onConnection(false);
        // Espera cada vez mais (1 s, 2 s, 4 s... até 30 s) para não martelar um servidor que caiu.
        timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempts++));
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      socket.close();
    };
  },
};

export const IS_STATIC_DEMO = import.meta.env.VITE_DEMO === "1";

export const api: Api = IS_STATIC_DEMO ? (await import("./demoApi")).createDemoApi() : httpApi;
