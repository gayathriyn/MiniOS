"""Persisted memory pool state."""

from __future__ import annotations

from sqlalchemy import Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timeutils import utcnow_iso
from app.database.base import Base
from app.models.simulation import new_id


class MemoryPool(Base):
    __tablename__ = "memory_pools"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    total_size: Mapped[int] = mapped_column(Integer, nullable=False)
    allocation_unit: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    blocks_json: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), nullable=False, default=utcnow_iso)
    updated_at: Mapped[str] = mapped_column(
        String(40), nullable=False, default=utcnow_iso, onupdate=utcnow_iso
    )
