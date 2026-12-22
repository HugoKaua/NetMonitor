import { useEffect, useState } from "react";
import { api, IS_STATIC_DEMO } from "./api";
import { IncidentList } from "./components/IncidentList";
import { useNetwork, useNow, useRoute, useTheme } from "./hooks";
import { Dashboard } from "./pages/Dashboard";
import { DevicePage } from "./pages/DevicePage";
import { Login } from "./pages/Login";
import type { Session } from "./types";

export function App() {
  const [session, setSession] = useState<Session | null | "loading">("loading");
  const [theme, toggleTheme] = useTheme();

  useEffect(() => {
    api.me().then(setSession, () => setSession(null));
    const expire = () => setSession(null);
    window.addEventListener("session-expired", expire);
    return () => window.removeEventListener("session-expired", expire);
  }, []);

  if (session === "loading") return null;
  if (!session) return <Login onLogin={setSession} />;
  return (
    <Shell
      session={session}
      theme={theme}
      toggleTheme={toggleTheme}
      onLogout={() => api.logout().finally(() => setSession(null))}
    />
  );
}

interface ShellProps {
  session: Session;
  theme: string;
  toggleTheme: () => void;
  onLogout: () => void;
}

function Shell({ session, theme, toggleTheme, onLogout }: ShellProps) {
  const { devices, incidents, online, error, reload } = useNetwork();
  const [page, id] = useRoute();
  const now = useNow();

  const device = page === "dispositivo" ? devices?.find((d) => d.id === Number(id)) : undefined;
  const open = incidents.filter((i) => i.ended_at === null).length;
  const locations = [...new Set((devices ?? []).map((d) => d.location).filter(Boolean))];

  useEffect(() => {
    document.title = open ? `(${open}) NetMonitor` : "NetMonitor";
  }, [open]);

  function content() {
    if (!devices) return error ? <p className="alert" role="alert">{error} <button type="button" onClick={reload}>Tentar de novo</button></p> : <p className="empty">Carregando a rede…</p>;
    if (page === "incidentes") {
      return (
        <>
          <h1>Incidentes</h1>
          <section className="panel">
            {incidents.length ? <IncidentList incidents={incidents} now={now} /> : <p className="empty">Nenhuma queda registrada até agora.</p>}
          </section>
        </>
      );
    }
    if (page === "dispositivo") {
      if (!device) return <p className="empty">Este dispositivo não existe mais. <a href="#/">Voltar ao painel</a></p>;
      return <DevicePage key={device.id} device={device} incidents={incidents.filter((i) => i.device_id === device.id)} locations={locations} now={now} reload={reload} />;
    }
    return <Dashboard devices={devices} incidents={incidents} now={now} reload={reload} />;
  }

  return (
    <>
      {session.demo && (
        <p className="demo-bar">
          Demonstração com uma rede simulada{IS_STATIC_DEMO && ": nada é salvo ou enviado"}.{" "}
          {IS_STATIC_DEMO && <a href="https://github.com/HugoKaua/NetMonitor">Ver o código</a>}
        </p>
      )}
      <header className="topbar">
        <a href="#/" className="brand"><img src="./favicon.svg" alt="" width="26" height="26" />NetMonitor</a>
        <nav aria-label="Principal">
          <a href="#/" aria-current={page === "incidentes" ? undefined : "page"}>Painel</a>
          <a href="#/incidentes" aria-current={page === "incidentes" ? "page" : undefined}>
            Incidentes{open > 0 && <span className="count" aria-label={`${open} em andamento`}>{open}</span>}
          </a>
        </nav>
        <div className="topbar-end">
          <span className={`live ${online ? "" : "is-off"}`} role="status">{online ? "Ao vivo" : "Reconectando…"}</span>
          <button type="button" className="quiet" onClick={toggleTheme}>{theme === "dark" ? "Tema claro" : "Tema escuro"}</button>
          {!IS_STATIC_DEMO && <button type="button" className="quiet" onClick={onLogout}>Sair</button>}
        </div>
      </header>
      <main className="page">{content()}</main>
    </>
  );
}
