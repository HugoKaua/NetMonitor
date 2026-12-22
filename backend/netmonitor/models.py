"""Tabelas. Horários são segundos Unix (UTC): facilita agrupar o histórico por período."""
from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    host: Mapped[str] = mapped_column(String(253))
    kind: Mapped[str] = mapped_column(String(20), default="other")
    location: Mapped[str] = mapped_column(String(80), default="")
    method: Mapped[str] = mapped_column(String(10), default="ping")
    port: Mapped[int | None]
    interval_s: Mapped[int] = mapped_column(default=30)
    latency_warn_ms: Mapped[int] = mapped_column(default=150)
    enabled: Mapped[bool] = mapped_column(default=True)
    snmp_community: Mapped[str | None] = mapped_column(String(80))
    snmp_if_index: Mapped[int | None]


class Sample(Base):
    __tablename__ = "samples"
    __table_args__ = (Index("ix_samples_device_ts", "device_id", "ts"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"))
    ts: Mapped[int]
    ok: Mapped[bool]
    latency_ms: Mapped[float | None]
    in_bps: Mapped[float | None]
    out_bps: Mapped[float | None]


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(primary_key=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), index=True)
    started_at: Mapped[int] = mapped_column(index=True)
    ended_at: Mapped[int | None]
    cause: Mapped[str] = mapped_column(String(200), default="")
