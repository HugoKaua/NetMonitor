"""Verificações de disponibilidade: ping, TCP e SNMP."""
import asyncio
import re
import sys
import time
from dataclasses import dataclass

from pysnmp.hlapi.v3arch.asyncio import SnmpEngine

from .models import Device
from .snmp import SnmpReading, read_device

IS_WINDOWS = sys.platform == "win32"
# "time=1.2 ms", "tempo=1ms", "tempo<1ms": o texto muda com o idioma, o formato não.
RTT_RE = re.compile(rb"[=<]\s*(\d+(?:[.,]\d+)?)\s*ms", re.I)


@dataclass
class Result:
    ok: bool
    latency_ms: float | None = None
    error: str = ""
    snmp: SnmpReading | None = None


def parse_ping(output: bytes, returncode: int) -> Result:
    # O ping do Windows sai com 0 até para "host inacessível"; só resposta real tem TTL.
    if returncode != 0 or b"TTL=" not in output.upper():
        return Result(False, error="Sem resposta ao ping")
    match = RTT_RE.search(output)
    return Result(True, float(match[1].replace(b",", b".")) if match else None)


async def ping(host: str, timeout_s: int = 2) -> Result:
    if IS_WINDOWS:
        args = ["ping", "-n", "1", "-w", str(timeout_s * 1000), host]
    else:
        args = ["ping", "-c", "1", "-W", str(timeout_s), host]
    try:
        proc = await asyncio.create_subprocess_exec(
            *args, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL
        )
    except FileNotFoundError:
        return Result(False, error="Comando ping não encontrado no servidor")
    try:
        output, _ = await asyncio.wait_for(proc.communicate(), timeout_s + 3)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        return Result(False, error="Sem resposta ao ping")
    return parse_ping(output, proc.returncode or 0)


async def tcp(host: str, port: int, timeout_s: float = 2) -> Result:
    start = time.perf_counter()
    try:
        _, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout_s)
    except TimeoutError:
        return Result(False, error=f"Porta {port} não respondeu")
    except ConnectionRefusedError:
        return Result(False, error=f"Porta {port} recusou a conexão")
    except OSError:
        return Result(False, error="Host inacessível")
    elapsed = (time.perf_counter() - start) * 1000
    writer.close()
    return Result(True, round(elapsed, 2))


class Prober:
    """Verifica equipamentos de verdade. A demonstração troca esta classe pela SimulatedProber."""

    def __init__(self) -> None:
        self._engine = SnmpEngine()

    async def check(self, device: Device) -> Result:
        if device.method == "snmp":
            start = time.perf_counter()
            reading = await self._read(device)
            if reading is None:
                return Result(False, error="Sem resposta SNMP")
            return Result(True, round((time.perf_counter() - start) * 1000, 2), snmp=reading)

        result = await (tcp(device.host, device.port or 0) if device.method == "tcp" else ping(device.host))
        if result.ok and device.snmp_community:
            result.snmp = await self._read(device)
        return result

    async def _read(self, device: Device) -> SnmpReading | None:
        return await read_device(
            self._engine,
            device.host,
            device.snmp_community or "public",
            device.snmp_if_index,
            printer=device.kind == "printer",
        )

    def close(self) -> None:
        self._engine.close_dispatcher()
