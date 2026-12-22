"""Rede simulada para demonstração. Nenhum pacote sai da máquina."""
import asyncio
import math
import random
import time

from sqlalchemy import func, select

from .db import SessionLocal
from .models import Device, Incident, Sample
from .probes import Result
from .schemas import Discovered
from .services import parse_private_network
from .snmp import SnmpReading

CAUSE = {"ping": "Sem resposta ao ping", "tcp": "Porta não respondeu", "snmp": "Sem resposta SNMP"}

# nome, host, tipo, local, método, porta, latência base, tráfego base (Mbps)
NETWORK = [
    ("Roteador principal", "10.20.0.1", "router", "Sala técnica", "ping", None, 2, 240),
    ("Firewall", "10.20.0.2", "router", "Sala técnica", "tcp", 443, 3, 210),
    ("Switch core", "10.20.0.10", "switch", "Sala técnica", "snmp", None, 1, 310),
    ("Servidor de arquivos", "10.20.0.20", "server", "Sala técnica", "tcp", 445, 2, 85),
    ("Servidor de backup", "10.20.0.21", "server", "Sala técnica", "ping", None, 3, 40),
    ("Switch recepção", "10.20.1.10", "switch", "Recepção", "snmp", None, 2, 28),
    ("Wi-Fi recepção", "10.20.1.30", "ap", "Recepção", "ping", None, 6, 0),
    ("Impressora recepção", "10.20.1.50", "printer", "Recepção", "ping", None, 9, 0),
    ("Switch escritório", "10.20.2.10", "switch", "Escritório", "snmp", None, 2, 64),
    ("Wi-Fi escritório", "10.20.2.30", "ap", "Escritório", "ping", None, 7, 0),
    ("Impressora escritório", "10.20.2.50", "printer", "Escritório", "ping", None, 11, 0),
    ("Switch depósito", "10.20.3.10", "switch", "Depósito", "snmp", None, 4, 18),
    ("Wi-Fi depósito", "10.20.3.30", "ap", "Depósito", "ping", None, 60, 0),
    ("Câmera doca 1", "10.20.3.41", "camera", "Depósito", "ping", None, 14, 0),
    ("Câmera doca 2", "10.20.3.42", "camera", "Depósito", "ping", None, 15, 0),
]
PROFILE = {row[1]: (row[6], row[7]) for row in NETWORK}
ALWAYS_DOWN = "10.20.3.42"
SUPPLIES = {
    "10.20.1.50": [{"name": "Toner preto", "percent": 64}],
    "10.20.2.50": [{"name": "Toner preto", "percent": 9}, {"name": "Cilindro", "percent": 71}],
}


def _day_factor(ts: float) -> float:
    """Movimento maior perto das 14h e menor de madrugada."""
    hour = time.localtime(ts).tm_hour + time.localtime(ts).tm_min / 60
    return 0.35 + 0.65 * max(0.0, math.cos((hour - 14) / 24 * 2 * math.pi) * 0.5 + 0.5)


def _latency(base: float, ts: float) -> float:
    spike = random.uniform(2, 5) if random.random() < 0.02 else 1
    return round(max(0.3, base * (0.8 + 0.5 * _day_factor(ts)) * random.uniform(0.8, 1.25) * spike), 2)


class SimulatedProber:
    def __init__(self) -> None:
        self._down_until: dict[str, float] = {}
        self._octets: dict[str, tuple[float, int, int]] = {}
        self._booted = time.time() - 41 * 86400

    async def check(self, device: Device) -> Result:
        await asyncio.sleep(random.uniform(0.01, 0.08))
        now = time.time()
        base, mbps = PROFILE.get(device.host, (12, 0))
        if device.host != ALWAYS_DOWN and random.random() < 0.0015:
            self._down_until[device.host] = now + random.uniform(60, 240)
        if device.host == ALWAYS_DOWN or self._down_until.get(device.host, 0) > now:
            return Result(False, error=CAUSE[device.method])
        reading = None
        if device.snmp_community:
            reading = SnmpReading(
                sys_name=device.name.lower().replace(" ", "-"),
                uptime_s=int(now - self._booted),
                supplies=SUPPLIES.get(device.host, []),
            )
            if mbps:
                before, octets_in, octets_out = self._octets.get(device.host, (now, 10**9, 10**9))
                rate = mbps * 1e6 / 8 * _day_factor(now) * random.uniform(0.75, 1.25) * (now - before)
                octets_in, octets_out = octets_in + int(rate), octets_out + int(rate * 0.38)
                self._octets[device.host] = (now, octets_in, octets_out)
                reading.in_octets, reading.out_octets = octets_in, octets_out
        return Result(True, _latency(base, now), snmp=reading)

    def close(self) -> None:
        pass


async def simulated_discover(cidr: str, known: set[str]) -> list[Discovered]:
    network = parse_private_network(cidr)
    await asyncio.sleep(1.2)
    hosts = [str(h) for h in network.hosts()]
    chosen = sorted(random.sample(hosts, min(5, len(hosts))), key=lambda h: int(h.split(".")[-1]))
    return [
        Discovered(host=h, name=None, latency_ms=round(random.uniform(1, 20), 1), already_added=h in known)
        for h in chosen
    ]


def seed_demo(hours: int = 24) -> None:
    """Cria a rede de exemplo e um dia de histórico, se o banco estiver vazio."""
    with SessionLocal.begin() as db:
        if db.scalar(select(func.count()).select_from(Device)):
            return
        now = int(time.time())
        for name, host, kind, location, method, port, base, mbps in NETWORK:
            snmp = method == "snmp" or kind == "printer" or bool(mbps)
            device = Device(
                name=name, host=host, kind=kind, location=location, method=method, port=port,
                interval_s=10, latency_warn_ms=80, snmp_community="demo" if snmp else None,
                snmp_if_index=1 if mbps else None,
            )  # fmt: skip
            db.add(device)
            db.flush()

            outage = None
            if host == ALWAYS_DOWN:
                outage = (now - 47 * 60, None)
            elif random.random() < 0.45:
                start = now - random.randint(2, hours - 1) * 3600
                outage = (start, start + random.randint(4, 35) * 60)
            if outage:
                db.add(Incident(device_id=device.id, started_at=outage[0], ended_at=outage[1],
                                cause=CAUSE[method]))  # fmt: skip
            for ts in range(now - hours * 3600, now, 120):
                down = bool(outage) and outage[0] <= ts < (outage[1] or now)
                rate = mbps * 1e6 * _day_factor(ts) * random.uniform(0.75, 1.25) if mbps and not down else None
                db.add(Sample(
                    device_id=device.id, ts=ts, ok=not down, latency_ms=None if down else _latency(base, ts),
                    in_bps=rate, out_bps=rate * 0.38 if rate else None,
                ))  # fmt: skip
