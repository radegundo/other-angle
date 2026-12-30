import base64
import binascii
import hashlib
import hmac
import re
from datetime import UTC, datetime
from typing import Literal

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from .database import Room

SEGMENT = 1_048_576
MAX_BYTES = 32 * SEGMENT


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Packet(Strict):
    packet: str = Field(min_length=9528, max_length=9528)

    def decode(self) -> bytes:
        try:
            raw = base64.b64decode(self.packet, validate=True)
        except (ValueError, binascii.Error):
            raise HTTPException(422, "Expected a base64 OAF1 request.") from None
        if len(raw) != 7144 or raw[:8] != b"OAF1\xdf\x00\x20\x00":
            raise HTTPException(422, "Invalid OAF1 request.")
        frames = memoryview(raw)[8:].cast("b")
        live = sum(sum(v * v for v in frames[k : k + 32]) >= 625 for k in range(0, len(frames), 32))
        if live < 111:
            raise HTTPException(422, "Choose a moment with more sound changes.")
        return raw


class NewRoom(Packet):
    ttl_minutes: int = Field(default=60, ge=5, le=1440)


class Revision(Strict):
    revision: int = Field(ge=1, le=2_147_483_646)


class Replacement(Revision, Packet):
    pass


class Approval(Revision):
    start_ms: int = Field(ge=0, le=86_400_000)
    duration_ms: int = Field(ge=5000, le=5000)
    size: int = Field(ge=1, le=MAX_BYTES)
    mime: Literal["video/mp4", "video/webm"]
    sha256: str = Field(pattern="^[0-9a-f]{64}$")


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def idempotency(request: Request) -> str:
    value = request.headers.get("idempotency-key", "")
    if len(request.headers.getlist("idempotency-key")) != 1 or not re.fullmatch(
        r"[a-zA-Z0-9_-]{16,96}", value
    ):
        raise HTTPException(422, "Supply a new random Idempotency-Key for each operation.")
    return digest(value.encode())


def issue(secret: bytes, room_id: str, key_digest: str, role: str) -> str:
    tag = hmac.digest(secret, f"oa1/{role}/{room_id}/{key_digest}".encode(), "sha256")
    return base64.urlsafe_b64encode(tag).decode().rstrip("=")


def state(room: Room, role: str):
    # Explicit projection. ORM state contains tokens' digests and approval keys.
    data = {
        name: getattr(room, name)
        for name in (
            "id",
            "state",
            "revision",
            "upload_id",
            "offset",
            "size",
            "mime",
            "start_ms",
            "duration_ms",
            "delivery_id",
            "sha256",
        )
    }
    data["role"] = role
    data["expires_at"] = datetime.fromtimestamp(room.expires, UTC).isoformat().replace("+00:00", "Z")
    return data


def inaccessible():
    return HTTPException(404, "Room unavailable. Check your invitation or start a new one.")


def conflict(reason: str = "The room changed. Refresh and try again."):
    return HTTPException(409, reason)


def check_revision(room: Room, revision: int):
    if room.revision != revision:
        raise conflict("The requester changed the moment. Search again.")
