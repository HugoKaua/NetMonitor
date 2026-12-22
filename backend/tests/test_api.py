import time

import pytest
from starlette.websockets import WebSocketDisconnect

from netmonitor.probes import Result
from netmonitor.services import parse_private_network

FAIL = Result(False, error="Sem resposta ao ping")


def check(client, device, times=1):
    for _ in range(times):
        response = client.post(f"/api/devices/{device['id']}/check")
    return response.json()


def wait_first_check(client, device):
    """O agendador faz a primeira verificação sozinho; espera ela gravar e avisar os painéis."""
    monitor = client.app.state.monitor
    for _ in range(100):
        if monitor.state(device["id"]).last_check and not monitor._lock(device["id"]).locked():
            return client.get("/api/devices").json()[0]
        time.sleep(0.1)
    raise AssertionError("o agendador não verificou o dispositivo")


def test_everything_private_requires_login(anonymous):
    for path in ("/api/devices", "/api/incidents", "/api/me", "/api/devices/1/history"):
        assert anonymous.get(path).status_code == 401
    with pytest.raises(WebSocketDisconnect), anonymous.websocket_connect("/api/ws") as ws:
        ws.receive_json()


def test_login_locks_after_five_wrong_passwords(anonymous):
    wrong = {"username": "admin", "password": "errada"}
    assert [anonymous.post("/api/login", json=wrong).status_code for _ in range(6)] == [401] * 5 + [429]


def test_websocket_refuses_other_origins(client):
    headers = {"origin": "https://site-malicioso.example"}
    with pytest.raises(WebSocketDisconnect), client.websocket_connect("/api/ws", headers=headers) as ws:
        ws.receive_json()


def test_scheduler_checks_new_device_by_itself(client, device):
    current = wait_first_check(client, device)
    assert (current["status"], current["latency_ms"], current["availability_24h"]) == ("up", 5.0, 100)


def test_outage_opens_one_incident_and_recovery_closes_it(client, device, prober):
    wait_first_check(client, device)
    prober.result = FAIL
    assert check(client, device, 2)["status"] == "up"
    assert check(client, device, 3)["status"] == "down"
    incidents = client.get("/api/incidents").json()
    assert len(incidents) == 1
    assert incidents[0]["ended_at"] is None and incidents[0]["cause"] == "Sem resposta ao ping"

    prober.result = Result(True, 3)
    assert check(client, device)["status"] == "up"
    incidents = client.get("/api/incidents").json()
    assert len(incidents) == 1 and incidents[0]["ended_at"] is not None


def test_events_arrive_by_websocket(client, device, prober):
    wait_first_check(client, device)
    prober.result = FAIL
    with client.websocket_connect("/api/ws") as ws:
        check(client, device, 3)
        events = [ws.receive_json() for _ in range(4)]
    assert [e["type"] for e in events] == ["device", "device", "device", "incident"]
    assert events[2]["device"]["status"] == "down"


def test_snmp_community_is_never_returned(client, device):
    body = {"name": "Switch", "host": "10.0.0.1", "interval_s": 3600}
    url = f"/api/devices/{device['id']}"
    saved = client.put(url, json=body | {"snmp_community": "segredo"})
    assert saved.json()["has_snmp"] is True and "segredo" not in saved.text
    assert client.put(url, json=body).json()["has_snmp"] is True  # ausente mantém
    assert client.put(url, json=body | {"snmp_community": ""}).json()["has_snmp"] is False


@pytest.mark.parametrize("host", ["-f", "10.0.0.1; reboot", "a b", ""])
def test_rejects_hosts_that_could_reach_the_shell(client, host):
    assert client.post("/api/devices", json={"name": "x", "host": host}).status_code == 422


def test_tcp_needs_port(client):
    body = {"name": "x", "host": "10.0.0.1", "method": "tcp"}
    assert client.post("/api/devices", json=body).status_code == 422


def test_history_reports_loss(client, device, prober):
    wait_first_check(client, device)
    prober.result = FAIL
    check(client, device)
    history = client.get(f"/api/devices/{device['id']}/history?range=1h").json()
    assert history["availability"] == 50
    assert sum(p["loss"] for p in history["points"]) > 0


def test_delete_removes_device_and_its_data(client, device, prober):
    wait_first_check(client, device)
    prober.result = FAIL
    check(client, device, 3)
    assert client.delete(f"/api/devices/{device['id']}").status_code == 204
    assert client.get("/api/devices").json() == [] and client.get("/api/incidents").json() == []


def test_paused_device_is_not_checked(client, device):
    body = {"name": "Switch", "host": "10.0.0.1", "enabled": False}
    assert client.put(f"/api/devices/{device['id']}", json=body).json()["status"] == "paused"
    assert client.post(f"/api/devices/{device['id']}/check").status_code == 409


def test_discovery_only_accepts_small_private_networks():
    assert parse_private_network("192.168.0.10/24").num_addresses == 256
    for bad in ("8.8.8.0/24", "10.0.0.0/8", "abc"):
        with pytest.raises(ValueError):
            parse_private_network(bad)
