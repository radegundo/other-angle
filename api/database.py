"""Transactional room state and byte storage. SQLite for local use, PostgreSQL for shared instances."""

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    LargeBinary,
    String,
    create_engine,
    delete,
    event,
    select,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from .config import Settings


class Base(DeclarativeBase):
    pass


class LimitGate(Base):
    __tablename__ = "limit_gate"
    id: Mapped[int] = mapped_column(primary_key=True)


class Creation(Base):
    """Short-lived replay barrier. No participant tokens or audio live here."""

    __tablename__ = "creation"
    key_digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    room_id: Mapped[str] = mapped_column(String(32), unique=True)
    body_digest: Mapped[str] = mapped_column(String(64))
    created: Mapped[int] = mapped_column(BigInteger, index=True)
    forget: Mapped[int] = mapped_column(BigInteger, index=True)


class Room(Base):
    __tablename__ = "room"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    owner: Mapped[str] = mapped_column(String(64))
    guest: Mapped[str] = mapped_column(String(64))
    expires: Mapped[int] = mapped_column(BigInteger, index=True)
    packet: Mapped[bytes] = mapped_column(LargeBinary)
    revision: Mapped[int] = mapped_column(default=1)
    state: Mapped[str] = mapped_column(String(12), default="waiting")
    upload_id: Mapped[str | None] = mapped_column(String(32), unique=True)
    approval_key: Mapped[str | None] = mapped_column(String(64))
    offset: Mapped[int] = mapped_column(default=0)
    size: Mapped[int] = mapped_column(default=0)
    start_ms: Mapped[int | None]
    duration_ms: Mapped[int | None]
    mime: Mapped[str | None] = mapped_column(String(32))
    sha256: Mapped[str | None] = mapped_column(String(64))
    delivery_id: Mapped[str | None] = mapped_column(String(32), unique=True)
    __table_args__ = (
        CheckConstraint("state IN ('waiting','declined','uploading','ready')"),
        CheckConstraint('revision > 0 AND "offset" >= 0 AND "offset" <= size AND size <= 33554432'),
        CheckConstraint(
            "(state='ready' AND delivery_id IS NOT NULL AND \"offset\"=size) OR (state!='ready' AND delivery_id IS NULL)"
        ),
        CheckConstraint(
            "(state IN ('waiting','declined') AND size=0 AND upload_id IS NULL) OR (state IN ('uploading','ready') AND size>0 AND upload_id IS NOT NULL)"
        ),
    )

    def reset_upload(self):
        self.upload_id = self.approval_key = self.sha256 = self.mime = None
        self.start_ms = self.duration_ms = None
        self.offset = self.size = 0
        self.state = "waiting"


class UsedApproval(Base):
    __tablename__ = "used_approval"
    room_id: Mapped[str] = mapped_column(ForeignKey("room.id", ondelete="CASCADE"), primary_key=True)
    key_digest: Mapped[str] = mapped_column(String(64), primary_key=True)


class Block(Base):
    __tablename__ = "block"
    room_id: Mapped[str] = mapped_column(ForeignKey("room.id", ondelete="CASCADE"), primary_key=True)
    start_byte: Mapped[int] = mapped_column(primary_key=True)
    data: Mapped[bytes] = mapped_column(LargeBinary)


class Database:
    def __init__(self, config: Settings):
        url = config.database()
        self.sqlite = url.startswith("sqlite:")
        if self.sqlite and url.endswith(":memory:"):
            raise ValueError("Use file-backed SQLite to preserve transaction isolation.")
        self.engine = create_engine(
            url,
            connect_args={"check_same_thread": False, "timeout": 15} if self.sqlite else {},
            hide_parameters=True,
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=5,
        )
        if self.sqlite:

            @event.listens_for(self.engine, "connect")
            def sqlite_settings(connection, _):
                for setting in ("foreign_keys=ON", "secure_delete=ON", "busy_timeout=15000"):
                    connection.execute("PRAGMA " + setting)

    def initialize(self):
        with self.engine.begin() as conn:
            if self.sqlite:
                conn.exec_driver_sql("PRAGMA journal_mode=WAL")
                conn.exec_driver_sql("BEGIN IMMEDIATE")
            else:
                conn.execute(text("SELECT pg_advisory_xact_lock(1839564231)"))
            Base.metadata.create_all(conn)
            conn.execute(text("INSERT INTO limit_gate(id) VALUES (1) ON CONFLICT (id) DO NOTHING"))

    @contextmanager
    def transaction(self, *, write: bool = False) -> Iterator[Session]:
        with Session(self.engine, expire_on_commit=False) as session, session.begin():
            if self.sqlite:
                session.connection().exec_driver_sql("BEGIN IMMEDIATE" if write else "BEGIN")
            yield session

    def cleanup(self, now: int):
        with self.transaction(write=True) as db:
            db.execute(delete(Room).where(Room.expires <= now))
            db.execute(delete(Creation).where(Creation.forget <= now))

    @staticmethod
    def lock_capacity(db: Session):
        # Serialize reservations only. Unrelated transfers do not share this lock on Postgres.
        db.execute(select(LimitGate.id).where(LimitGate.id == 1).with_for_update()).scalar_one()
