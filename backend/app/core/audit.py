import json
from typing import Any, Optional

from sqlalchemy.orm import Session

from app.core.permissions import AuthContext


def record_audit_log(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[Any] = None,
    ctx: Optional[AuthContext] = None,
    school_id: Optional[str] = None,
    user_id: Optional[str] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> None:
    from app.models.core import AuditLog

    resolved_school_id = school_id or (ctx.school_id if ctx else None)
    resolved_user_id = user_id or (ctx.user_id if ctx else None)
    resolved_ip = ip_address or (ctx.ip_address if ctx else None)
    resolved_ua = user_agent or (ctx.user_agent if ctx else None)

    serialized = None
    if details is not None:
        if isinstance(details, str):
            serialized = details
        else:
            serialized = json.dumps(details, default=str)[:4000]

    entry = AuditLog(
        school_id=resolved_school_id,
        user_id=resolved_user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=serialized,
        ip_address=resolved_ip,
        user_agent=resolved_ua,
    )
    db.add(entry)
