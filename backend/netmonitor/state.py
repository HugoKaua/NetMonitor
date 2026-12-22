"""Estado ao vivo de um dispositivo e as regras de quando ele cai, volta ou fica lento.

Sem banco, rede ou relógio: recebe resultados e devolve transições. É o que os testes cobrem de perto.
"""
from collections import deque
from dataclasses import dataclass, field
from enum import Enum

from .probes import Result
from .snmp import octets_to_bps

RECENT_SIZE = 30


class Transition(Enum):
    WENT_DOWN = "down"
    RECOVERED = "up"


@dataclass
class LiveState:
    failures_to_down: int = 3
    status: str = "unknown"
    since: int | None = None
    last_check: int | None = None
    latency_ms: float | None = None
    error: str = ""
    in_bps: float | None = None
    out_bps: float | None = None
    sys_name: str | None = None
    uptime_s: int | None = None
    supplies: list[dict] = field(default_factory=list)
    recent: deque = field(default_factory=lambda: deque(maxlen=RECENT_SIZE))
    failures: int = 0
    first_failure: int | None = None
    _counters: tuple[int, int | None, int | None] | None = None

    def apply(self, result: Result, now: int, warn_ms: int) -> Transition | None:
        self.last_check = now
        self.latency_ms = result.latency_ms if result.ok else None
        self.error = result.error
        self.recent.append(self.latency_ms if result.ok else None)
        self._apply_snmp(result, now)

        if not result.ok:
            self.failures += 1
            self.first_failure = self.first_failure or now
            # Uma perda isolada é normal; só falhas seguidas viram queda.
            if self.failures >= self.failures_to_down and self.status != "down":
                self._set("down", self.first_failure)
                return Transition.WENT_DOWN
            return None

        was_down = self.status == "down"
        self.failures, self.first_failure = 0, None
        self._set("slow" if (result.latency_ms or 0) > warn_ms else "up", now)
        return Transition.RECOVERED if was_down else None

    def _set(self, status: str, ts: int) -> None:
        if status != self.status:
            self.status, self.since = status, ts

    def _apply_snmp(self, result: Result, now: int) -> None:
        reading = result.snmp
        if reading is None:
            self.in_bps = self.out_bps = None
            return
        if self._counters:
            before, prev_in, prev_out = self._counters
            self.in_bps = octets_to_bps(prev_in, reading.in_octets, now - before)
            self.out_bps = octets_to_bps(prev_out, reading.out_octets, now - before)
        self._counters = (now, reading.in_octets, reading.out_octets)
        self.sys_name, self.uptime_s, self.supplies = reading.sys_name, reading.uptime_s, reading.supplies
