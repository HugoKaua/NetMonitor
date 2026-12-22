import asyncio

from netmonitor.config import Settings
from netmonitor.db import SessionLocal, init_db
from netmonitor.demo import NETWORK, seed_demo
from netmonitor.hub import Hub
from netmonitor.models import Device, Incident
from netmonitor.monitor import Monitor
from netmonitor.probes import Result


async def test_open_incident_survives_restart(tmp_path):
    init_db(f"sqlite:///{tmp_path}/r.db")
    with SessionLocal.begin() as db:
        device = Device(name="AP", host="10.0.0.9")
        db.add(device)
        db.flush()
        db.add(Incident(device_id=device.id, started_at=100, cause="Sem resposta"))
    monitor = Monitor(Settings(), prober=None, hub=Hub())
    monitor._restore()
    assert (monitor.state(device.id).status, monitor.state(device.id).since) == ("down", 100)

    for _ in range(4):  # continua fora do ar: não abre um segundo incidente
        await monitor._record(device, Result(False, error="Sem resposta"))
    with SessionLocal() as db:
        assert db.query(Incident).count() == 1


def test_demo_seed_runs_once(tmp_path):
    init_db(f"sqlite:///{tmp_path}/d.db")
    seed_demo(hours=3)
    seed_demo(hours=3)
    with SessionLocal() as db:
        assert db.query(Device).count() == len(NETWORK)


async def test_manual_check_waits_for_the_running_one_instead_of_being_ignored(tmp_path):
    init_db(f"sqlite:///{tmp_path}/c.db")
    with SessionLocal.begin() as db:
        device = Device(name="AP", host="10.0.0.9")
        db.add(device)

    class SlowProber:
        calls = running = overlap = 0

        async def check(self, device):
            self.calls += 1
            self.running += 1
            self.overlap = max(self.overlap, self.running)
            await asyncio.sleep(0.05)
            self.running -= 1
            return Result(True, float(self.calls))

    prober = SlowProber()
    monitor = Monitor(Settings(), prober=prober, hub=Hub())
    scheduled = asyncio.create_task(monitor.check(device))
    await asyncio.sleep(0.01)
    await monitor.check(device)  # "Verificar agora" no meio da verificação automática
    await scheduled
    assert monitor.state(device.id).latency_ms == 2
    assert prober.overlap == 1  # e nunca duas ao mesmo tempo no mesmo dispositivo
