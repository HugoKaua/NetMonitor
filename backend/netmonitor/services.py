"""Consultas e montagem das respostas."""
import asyncio
import ipaddress
import socket
import time

from sqlalchemy import Integer, case, cast, func, select
from sqlalchemy.orm import Session

from .models import Device, Sample
from .probes import ping
from .schemas import DeviceListItem, DeviceOut, Discovered, History, HistoryPoint
from .state import LiveState

# período -> (segundos, tamanho de cada ponto do gráfico)
RANGES = {"1h": (3600, 60), "24h": (86400, 900), "7d": (7 * 86400, 7200), "30d": (30 * 86400, 28800)}
MAX_DISCOVERY_HOSTS = 256


def device_out(device: Device, state: LiveState) -> DeviceOut:
    return DeviceOut(
        **{
            name: getattr(device, name)
            for name in (
                "id", "name", "host", "kind", "location", "method", "port",
                "interval_s", "latency_warn_ms", "enabled", "snmp_if_index",
            )
        },
        has_snmp=bool(device.snmp_community),
        status=state.status if device.enabled else "paused",
        since=state.since,
        last_check=state.last_check,
        latency_ms=state.latency_ms,
        error=state.error,
        in_bps=state.in_bps,
        out_bps=state.out_bps,
        sys_name=state.sys_name,
        uptime_s=state.uptime_s,
        supplies=state.supplies,
        recent=list(state.recent),
    )  # fmt: skip


def list_devices(db: Session, monitor) -> list[DeviceListItem]:
    since = int(time.time()) - 86400
    availability = dict(
        db.execute(
            select(Sample.device_id, func.avg(cast(Sample.ok, Integer)) * 100)
            .where(Sample.ts >= since)
            .group_by(Sample.device_id)
        ).all()
    )
    devices = db.scalars(select(Device).order_by(Device.location, Device.name))
    return [
        DeviceListItem(
            **device_out(d, monitor.state(d.id)).model_dump(), availability_24h=availability.get(d.id)
        )
        for d in devices
    ]


def history(db: Session, device_id: int, range_: str) -> History:
    span, bucket = RANGES[range_]
    end = int(time.time())
    start = (end - span) // bucket * bucket
    slot = (Sample.ts // bucket * bucket).label("slot")
    rows = db.execute(
        select(
            slot,
            func.avg(Sample.latency_ms),
            func.max(Sample.latency_ms),
            func.sum(case((Sample.ok, 0), else_=1)),
            func.count(),
            func.avg(Sample.in_bps),
            func.avg(Sample.out_bps),
        )
        .where(Sample.device_id == device_id, Sample.ts >= start)
        .group_by(slot)
        .order_by(slot)
    ).all()
    total, failed = sum(r[4] for r in rows), sum(r[3] for r in rows)
    return History(
        start=start,
        end=end,
        bucket_s=bucket,
        availability=(total - failed) * 100 / total if total else None,
        points=[
            HistoryPoint(ts=r[0], avg_ms=r[1], max_ms=r[2], loss=r[3] / r[4], in_bps=r[5], out_bps=r[6])
            for r in rows
        ],
    )


def parse_private_network(cidr: str) -> ipaddress.IPv4Network:
    try:
        network = ipaddress.IPv4Network(cidr.strip(), strict=False)
    except ValueError:
        raise ValueError("Informe uma faixa como 192.168.0.0/24") from None
    if not network.is_private:
        raise ValueError("A busca só funciona em redes privadas")
    if network.num_addresses > MAX_DISCOVERY_HOSTS:
        raise ValueError(f"Faixa grande demais: use no máximo {MAX_DISCOVERY_HOSTS} endereços (/24)")
    return network


async def discover(cidr: str, known: set[str]) -> list[Discovered]:
    slots = asyncio.Semaphore(64)

    async def probe(ip: str) -> Discovered | None:
        async with slots:
            result = await ping(ip, timeout_s=1)
        if not result.ok:
            return None
        try:
            name = (await asyncio.wait_for(asyncio.to_thread(socket.gethostbyaddr, ip), 2))[0]
        except (OSError, TimeoutError):
            name = None
        return Discovered(host=ip, name=name, latency_ms=result.latency_ms, already_added=ip in known)

    found = await asyncio.gather(*(probe(str(ip)) for ip in parse_private_network(cidr).hosts()))
    return [item for item in found if item]
