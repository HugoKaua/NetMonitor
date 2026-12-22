import pytest
from fastapi.testclient import TestClient

from netmonitor.api.routes import limiter
from netmonitor.config import get_settings
from netmonitor.probes import Result


class FakeProber:
    """Responde o que o teste mandar, sem usar a rede."""

    def __init__(self):
        self.result = Result(True, 5.0)

    async def check(self, device):
        return self.result

    def close(self):
        pass


@pytest.fixture
def prober():
    return FakeProber()


@pytest.fixture
def anonymous(tmp_path, monkeypatch, prober):
    monkeypatch.setenv("NETMONITOR_DATABASE_URL", f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("NETMONITOR_ADMIN_PASSWORD", "senha-de-teste")
    monkeypatch.setenv("NETMONITOR_SECRET_KEY", "chave-de-teste-com-mais-de-32-caracteres")
    monkeypatch.delenv("NETMONITOR_DEMO", raising=False)
    get_settings.cache_clear()
    monkeypatch.setattr("netmonitor.main.Prober", lambda: prober)
    limiter._failures.clear()
    from netmonitor.main import create_app

    with TestClient(create_app()) as client:
        yield client
    get_settings.cache_clear()


@pytest.fixture
def client(anonymous):
    response = anonymous.post("/api/login", json={"username": "admin", "password": "senha-de-teste"})
    assert response.status_code == 200
    return anonymous


@pytest.fixture
def device(client):
    # Intervalo longo: depois da primeira verificação, só as do próprio teste acontecem.
    body = {"name": "Switch", "host": "10.0.0.1", "kind": "switch", "interval_s": 3600}
    return client.post("/api/devices", json=body).json()
