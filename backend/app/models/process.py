"""Simulated process lifecycle records and event history."""

from __future__ import annotations

from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.timeutils import utcnow_iso
from app.database.base import Base
from app.models.simulation import new_id


class Process(Base):
    __tablename__ = "processes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    state: Mapped[str] = mapped_column(String(16), nullable=False, default="NEW", index=True)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[str] = mapped_column(String(40), nullable=False, default=utcnow_iso)
    updated_at: Mapped[str] = mapped_column(
        String(40), nullable=False, default=utcnow_iso, onupdate=utcnow_iso
    )

    events: Mapped[list["ProcessEvent"]] = relationship(
        back_populates="process",
        cascade="all, delete-orphan",
        order_by="ProcessEvent.id",
    )


class ProcessEvent(Base):
    __tablename__ = "process_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    process_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("processes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    action: Mapped[str] = mapped_column(String(24), nullable=False)
    from_state: Mapped[str] = mapped_column(String(16), nullable=False, default="")
    to_state: Mapped[str] = mapped_column(String(16), nullable=False)
    timestamp: Mapped[str] = mapped_column(String(40), nullable=False, default=utcnow_iso)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")

    process: Mapped[Process] = relationship(back_populates="events")
