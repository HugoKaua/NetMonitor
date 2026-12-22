import { type FormEvent, useState } from "react";
import { api } from "../api";
import { ms } from "../format";
import type { Discovered } from "../types";
import { Dialog } from "./Dialog";

export function Discovery({ onClose, onPick }: { onClose: () => void; onPick: (host: string) => void }) {
  const [found, setFound] = useState<Discovered[] | null>(null);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cidr = String(new FormData(event.currentTarget).get("cidr"));
    setSearching(true);
    setError("");
    setFound(null);
    try {
      setFound(await api.discover(cidr));
    } catch (reason) {
      setError((reason as Error).message);
    }
    setSearching(false);
  }

  return (
    <Dialog title="Buscar na rede" onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>Faixa de IPs</span>
          <input name="cidr" required defaultValue="192.168.0.0/24" autoCapitalize="none" spellCheck={false} autoFocus />
          <small>Rede privada com até 256 endereços. Busque só em redes que você tem permissão para verificar.</small>
        </label>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="primary" disabled={searching}>{searching ? "Buscando…" : "Buscar dispositivos"}</button>
        </div>
      </form>
      <div aria-live="polite">
        {found?.length === 0 && <p className="empty">Ninguém respondeu nessa faixa. Confira se ela é a da sua rede.</p>}
        {found && found.length > 0 && (
          <ul className="found">
            {found.map((item) => (
              <li key={item.host}>
                <span><strong>{item.host}</strong>{item.name && <small>{item.name}</small>}</span>
                <span className="muted">{ms(item.latency_ms)}</span>
                {item.already_added ? <span className="muted">Já adicionado</span> : (
                  <button type="button" onClick={() => onPick(item.host)}>Adicionar</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
