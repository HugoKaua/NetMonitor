"""Leitura SNMP v2c. Só GET: nenhuma função aqui altera configuração de equipamento."""
from dataclasses import dataclass, field

from pysnmp.hlapi.v3arch.asyncio import (
    CommunityData,
    ContextData,
    ObjectIdentity,
    ObjectType,
    SnmpEngine,
    UdpTransportTarget,
    get_cmd,
)
from pysnmp.proto.rfc1905 import EndOfMibView, NoSuchInstance, NoSuchObject

SYS_UPTIME = "1.3.6.1.2.1.1.3.0"
SYS_NAME = "1.3.6.1.2.1.1.5.0"
IF_HC_IN = "1.3.6.1.2.1.31.1.1.1.6"
IF_HC_OUT = "1.3.6.1.2.1.31.1.1.1.10"
# Printer-MIB: suprimentos da impressora (toner, cilindro)
SUPPLY_NAME = "1.3.6.1.2.1.43.11.1.1.6.1"
SUPPLY_MAX = "1.3.6.1.2.1.43.11.1.1.8.1"
SUPPLY_LEVEL = "1.3.6.1.2.1.43.11.1.1.9.1"
MAX_SUPPLIES = 4


@dataclass
class SnmpReading:
    sys_name: str | None = None
    uptime_s: int | None = None
    in_octets: int | None = None
    out_octets: int | None = None
    supplies: list[dict] = field(default_factory=list)


async def snmp_get(
    engine: SnmpEngine, host: str, community: str, oids: list[str], port: int = 161, timeout: float = 1.5
) -> dict[str, object] | None:
    """Retorna {oid: valor}, sem os OIDs que o equipamento não tem. None = não respondeu."""
    try:
        target = await UdpTransportTarget.create((host, port), timeout=timeout, retries=1)
    except Exception:  # nome que não resolve
        return None
    error, status, _, binds = await get_cmd(
        engine,
        CommunityData(community, mpModel=1),
        target,
        ContextData(),
        *(ObjectType(ObjectIdentity(oid)) for oid in oids),
        lookupMib=False,
    )
    if error or status:
        return None
    missing = (NoSuchInstance, NoSuchObject, EndOfMibView)
    return {str(name): value for name, value in binds if not isinstance(value, missing)}


async def read_device(
    engine: SnmpEngine, host: str, community: str, if_index: int | None, printer: bool, port: int = 161
) -> SnmpReading | None:
    oids = [SYS_UPTIME, SYS_NAME]
    if if_index:
        oids += [f"{IF_HC_IN}.{if_index}", f"{IF_HC_OUT}.{if_index}"]
    values = await snmp_get(engine, host, community, oids, port)
    if values is None:
        return None

    def number(oid: str) -> int | None:
        return int(values[oid]) if oid in values else None

    ticks = number(SYS_UPTIME)
    reading = SnmpReading(
        sys_name=str(values[SYS_NAME]) if SYS_NAME in values else None,
        uptime_s=ticks // 100 if ticks is not None else None,  # TimeTicks = centésimos de segundo
        in_octets=number(f"{IF_HC_IN}.{if_index}"),
        out_octets=number(f"{IF_HC_OUT}.{if_index}"),
    )
    if printer:
        slots = range(1, MAX_SUPPLIES + 1)
        wanted = [f"{base}.{i}" for i in slots for base in (SUPPLY_NAME, SUPPLY_MAX, SUPPLY_LEVEL)]
        reading.supplies = parse_supplies(await snmp_get(engine, host, community, wanted, port) or {})
    return reading


def parse_supplies(values: dict[str, object]) -> list[dict]:
    supplies = []
    for i in range(1, MAX_SUPPLIES + 1):
        try:
            capacity, level = int(values[f"{SUPPLY_MAX}.{i}"]), int(values[f"{SUPPLY_LEVEL}.{i}"])
        except (KeyError, ValueError):
            continue
        # Valores negativos são códigos da RFC 3805 ("desconhecido"), não níveis.
        if capacity <= 0 or level < 0:
            continue
        name = str(values.get(f"{SUPPLY_NAME}.{i}", "")).strip("\x00 ") or f"Suprimento {i}"
        supplies.append({"name": name, "percent": min(100, round(level * 100 / capacity))})
    return supplies


def octets_to_bps(previous: int | None, current: int | None, seconds: float) -> float | None:
    """Converte dois valores do contador em bits por segundo."""
    if previous is None or current is None or seconds <= 0:
        return None
    if current < previous:  # equipamento reiniciou e zerou o contador
        return None
    return (current - previous) * 8 / seconds
