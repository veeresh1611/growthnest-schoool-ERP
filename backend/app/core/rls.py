"""PostgreSQL Row-Level Security (RLS) policy generator for all tenant-scoped tables."""
from typing import List
from sqlalchemy import text
from sqlalchemy.engine import Connection

from app.core.database import Base, TenantScopedMixin
import app.models  # noqa: F401


def get_tenant_table_names() -> List[str]:
    names = []
    for mapper in Base.registry.mappers:
        cls = mapper.class_
        if issubclass(cls, TenantScopedMixin):
            names.append(cls.__tablename__)
    return sorted(set(names))


def apply_postgresql_rls_policies(conn: Connection) -> int:
    """Enables and forces strict school_id Row-Level Security on every tenant table in PostgreSQL."""
    if conn.dialect.name != "postgresql":
        return 0

    tables = get_tenant_table_names()
    for table in tables:
        conn.execute(text(f'ALTER TABLE "{table}" ENABLE ROW LEVEL SECURITY'))
        conn.execute(text(f'ALTER TABLE "{table}" FORCE ROW LEVEL SECURITY'))
        conn.execute(text(f'DROP POLICY IF EXISTS tenant_isolation_{table} ON "{table}"'))
        conn.execute(
            text(
                f"""
                CREATE POLICY tenant_isolation_{table} ON "{table}"
                USING (
                    current_setting('app.is_platform_admin', true) = 'true'
                    OR school_id = NULLIF(current_setting('app.current_school_id', true), '')
                )
                WITH CHECK (
                    current_setting('app.is_platform_admin', true) = 'true'
                    OR school_id = NULLIF(current_setting('app.current_school_id', true), '')
                )
                """
            )
        )
    return len(tables)
