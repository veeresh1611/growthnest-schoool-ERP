import uuid
from datetime import datetime, timezone
from typing import Generator, Optional

from sqlalchemy import DateTime, String, create_engine, event, text
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    ORMExecuteState,
    Session,
    mapped_column,
    sessionmaker,
    with_loader_criteria,
)

from app.core.config import settings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Base(DeclarativeBase):
    pass


class TimestampMixin:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class SoftDeleteMixin:
    deleted_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None, index=True
    )


class TenantScopedMixin:
    """Marker & column mixin for every school-owned database entity."""
    school_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)


connect_args = {}
engine_kwargs = {"pool_pre_ping": True}

if settings.DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
else:
    engine_kwargs["pool_size"] = 10
    engine_kwargs["max_overflow"] = 20

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    **engine_kwargs,
)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@event.listens_for(Session, "do_orm_execute")
def _enforce_tenant_isolation(execute_state: ORMExecuteState):
    """
    Defense-in-depth ORM tenant isolation complementing PostgreSQL RLS.
    When a session has `enforce_tenant=True` and is NOT in platform_admin bypass mode,
    every ORM SELECT against any TenantScopedMixin subclass is automatically filtered
    by `school_id == session.info['school_id']`.
    """
    if (
        execute_state.is_select
        and not execute_state.is_column_load
        and not execute_state.is_relationship_load
    ):
        info = execute_state.session.info
        if info.get("enforce_tenant") and not info.get("is_platform_admin"):
            school_id = info.get("school_id")
            if not school_id:
                raise RuntimeError("Tenant isolation violation: missing school_id in session context.")
            execute_state.statement = execute_state.statement.options(
                with_loader_criteria(
                    TenantScopedMixin,
                    lambda cls: cls.school_id == school_id,
                    include_aliases=True,
                )
            )


def set_tenant_context(
    db: Session,
    school_id: Optional[str] = None,
    is_platform_admin: bool = False,
) -> None:
    """
    Applies tenant context both to SQLAlchemy ORM session metadata and,
    when connected to PostgreSQL, to PostgreSQL transaction-local RLS GUC variables.
    """
    db.info["school_id"] = school_id
    db.info["is_platform_admin"] = is_platform_admin
    db.info["enforce_tenant"] = bool(school_id) and not is_platform_admin

    if settings.is_postgres:
        db.execute(
            text("SELECT set_config('app.current_school_id', :sid, true)"),
            {"sid": school_id or ""},
        )
        db.execute(
            text("SELECT set_config('app.is_platform_admin', :adm, true)"),
            {"adm": "true" if is_platform_admin else "false"},
        )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
