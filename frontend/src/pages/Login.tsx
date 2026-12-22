import { type FormEvent, useState } from "react";
import { api } from "../api";
import { PortArt } from "../components/PortArt";
import type { Session } from "../types";

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      onLogin(await api.login(String(form.get("username")), String(form.get("password"))));
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit} className="form">
        <PortArt status={busy ? "up" : "unknown"} lastCheck={null} />
        <h1>NetMonitor</h1>
        <p className="muted">Entre para ver o estado da rede.</p>
        {error && <p className="alert" role="alert">{error}</p>}
        <label className="field"><span>Usuário</span><input name="username" required autoComplete="username" autoCapitalize="none" autoFocus /></label>
        <label className="field"><span>Senha</span><input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="primary" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
