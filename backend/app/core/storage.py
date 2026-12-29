import os
import re
import uuid
from pathlib import Path
from typing import Optional, Tuple

from fastapi import HTTPException, UploadFile, status

from app.core.config import settings

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

ALLOWED_DOCUMENT_TYPES = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "text/csv": ".csv",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
}


def _check_magic_bytes(data: bytes, content_type: str) -> bool:
    if content_type == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    if content_type == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if content_type == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if content_type == "application/pdf":
        return data.startswith(b"%PDF")
    if content_type == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
        return data.startswith(b"PK\x03\x04")
    if content_type == "text/csv":
        return b"\x00" not in data[:1024]
    return False


class StorageService:
    def __init__(self):
        self.backend = settings.STORAGE_BACKEND.lower()
        self.local_root = Path(settings.LOCAL_STORAGE_DIR).resolve()
        if self.backend == "local":
            self.local_root.mkdir(parents=True, exist_ok=True)
        self._s3_client = None

    def _get_s3(self):
        if self._s3_client is None:
            import boto3
            kwargs = {
                "region_name": settings.S3_REGION,
                "aws_access_key_id": settings.S3_ACCESS_KEY_ID,
                "aws_secret_access_key": settings.S3_SECRET_ACCESS_KEY,
            }
            if settings.S3_ENDPOINT_URL:
                kwargs["endpoint_url"] = settings.S3_ENDPOINT_URL
            self._s3_client = boto3.client("s3", **kwargs)
        return self._s3_client

    async def save_upload(
        self,
        file: UploadFile,
        school_id: str,
        category: str,
        images_only: bool = False,
    ) -> Tuple[str, int, str]:
        """
        Validates file type, magic bytes, and size, then stores under
        `schools/{school_id}/{category}/{uuid}{ext}`.
        Returns (storage_key, size_bytes, content_type).
        """
        allowed = ALLOWED_IMAGE_TYPES if images_only else ALLOWED_DOCUMENT_TYPES
        content_type = (file.content_type or "").lower()
        if content_type not in allowed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type '{content_type}'. Allowed: {', '.join(allowed.keys())}",
            )

        data = await file.read()
        max_mb = settings.MAX_IMAGE_UPLOAD_MB if images_only else settings.MAX_DOCUMENT_UPLOAD_MB
        max_bytes = max_mb * 1024 * 1024
        if len(data) == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
        if len(data) > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds maximum allowed size of {max_mb} MB",
            )
        if not _check_magic_bytes(data, content_type):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File signature does not match declared file type",
            )

        safe_cat = re.sub(r"[^a-zA-Z0-9_-]", "", category) or "misc"
        ext = allowed[content_type]
        key = f"schools/{school_id}/{safe_cat}/{uuid.uuid4().hex}{ext}"

        if self.backend == "s3":
            self._get_s3().put_object(
                Bucket=settings.S3_BUCKET_NAME,
                Key=key,
                Body=data,
                ContentType=content_type,
            )
        else:
            dest = (self.local_root / key).resolve()
            if not str(dest).startswith(str(self.local_root)):
                raise HTTPException(status_code=400, detail="Invalid storage path")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)

        return key, len(data), content_type

    def read_bytes(self, key: str, expected_school_id: Optional[str] = None) -> Tuple[bytes, str]:
        if expected_school_id and not key.startswith(f"schools/{expected_school_id}/"):
            raise HTTPException(status_code=403, detail="Unauthorized file access")

        ext = os.path.splitext(key)[1].lower()
        ct_map = {
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
            ".pdf": "application/pdf",
            ".csv": "text/csv",
            ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }
        content_type = ct_map.get(ext, "application/octet-stream")

        if self.backend == "s3":
            obj = self._get_s3().get_object(Bucket=settings.S3_BUCKET_NAME, Key=key)
            return obj["Body"].read(), obj.get("ContentType", content_type)

        path = (self.local_root / key).resolve()
        if not str(path).startswith(str(self.local_root)) or not path.is_file():
            raise HTTPException(status_code=404, detail="File not found")
        return path.read_bytes(), content_type

    def get_local_path(self, key: str) -> Optional[Path]:
        if self.backend != "local" or not key:
            return None
        path = (self.local_root / key).resolve()
        if str(path).startswith(str(self.local_root)) and path.is_file():
            return path
        return None


storage_service = StorageService()
