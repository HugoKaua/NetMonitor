import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Kind = Literal["router", "switch", "ap", "server", "printer", "camera", "other"]
Method = Literal["ping", "tcp", "snmp"]
Status = Literal["up", "slow", "down", "paused", "unknown"]

# Começar por letra ou número impede que o host vire uma opção do comando ping ("-f").
HOST_RE = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9.\-]{0,251}[A-Za-z0-9])?$|^[0-9A-Fa-f]*:[0-9A-Fa-f:.]+$")


class DeviceIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    host: str
    kind: Kind = "other"
    location: str = Field(default="", max_length=80)
    method: Method = "ping"
    port: int | None = Field(default=None, ge=1, le=65535)
    interval_s: int = Field(default=30, ge=5, le=3600)
    latency_warn_ms: int = Field(default=150, ge=1, le=10000)
    enabled: bool = True
    # Ausente = mantém a atual; vazio = remove.
    snmp_community: str | None = Field(default=None, max_length=80)
    snmp_if_index: int | None = Field(default=None, ge=1)

    @field_validator("host")
    @classmethod
    def _host(cls, value: str) -> str:
        if not HOST_RE.match(value):
            raise ValueError("informe um IP ou nome de host válido")
        return value

    @model_validator(mode="after")
    def _port_for_tcp(self):
        if self.method == "tcp" and self.port is None:
            raise ValueError("a verificação TCP precisa de uma porta")
        return self


class Supply(BaseModel):
    name: str
    percent: int


class DeviceOut(BaseModel):
    id: int
    name: str
    host: str
    kind: Kind
    location: str
    method: Method
    port: int | None
    interval_s: int
    latency_warn_ms: int
    enabled: bool
    has_snmp: bool  # a community em si nunca sai da API
    snmp_if_index: int | None
    status: Status
    since: int | None
    last_check: int | None
    latency_ms: float | None
    error: str
    in_bps: float | None
    out_bps: float | None
    sys_name: str | None
    uptime_s: int | None
    supplies: list[Supply]
    recent: list[float | None]


class DeviceListItem(DeviceOut):
    availability_24h: float | None


class HistoryPoint(BaseModel):
    ts: int
    avg_ms: float | None
    max_ms: float | None
    loss: float
    in_bps: float | None
    out_bps: float | None


class History(BaseModel):
    start: int
    end: int
    bucket_s: int
    availability: float | None
    points: list[HistoryPoint]


class IncidentOut(BaseModel):
    id: int
    device_id: int
    device_name: str
    started_at: int
    ended_at: int | None
    cause: str


class LoginIn(BaseModel):
    username: str = Field(max_length=80)
    password: str = Field(max_length=200)


class DiscoveryIn(BaseModel):
    cidr: str = Field(max_length=43)


class Discovered(BaseModel):
    host: str
    name: str | None
    latency_ms: float | None
    already_added: bool
