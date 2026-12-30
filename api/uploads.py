"""Checked offset writes, independent validation, and an idempotent final state."""

import hmac
import re
import secrets
import subprocess
import sys
import threading
from hashlib import sha256
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Body, HTTPException, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .database import Block, Room, UsedApproval
from .rooms import access
from .schema import SEGMENT, Approval, check_revision, conflict, idempotency, inaccessible, state

router = APIRouter(prefix="/api/rooms/{room_id}")
PATCH_TYPE = "application/offset+octet-stream"
inspectors = threading.BoundedSemaphore(2)


@router.post("/uploads")
def approve(room_id: str, request: Request, response: Response, body: Approval):
    key = idempotency(request)
    with access(request, room_id, "guest", write=True, reserve=True) as (db, room, role):
        check_revision(room, body.revision)
        metadata = body.model_dump(exclude={"revision"})
        if room.approval_key == key:
            if any(getattr(room, k) != v for k, v in metadata.items()):
                raise conflict("This key belongs to a different excerpt.")
            response.status_code = 200
            return state(room, role)
        if room.state != "waiting" or db.get(UsedApproval, (room_id, key)):
            raise conflict("That approval has ended or another excerpt is in progress.")
        approvals = db.scalar(
            select(func.count()).select_from(UsedApproval).where(UsedApproval.room_id == room_id)
        )
        if approvals >= 24:
            raise HTTPException(429, "Create a new room to continue.")
        reserved = db.scalar(select(func.coalesce(func.sum(Room.size), 0)))
        if reserved + body.size > request.app.state.config.max_stored_bytes:
            raise HTTPException(
                429, "Storage is full. Try again after another room expires.", headers={"Retry-After": "60"}
            )
        room.state = "uploading"
        room.upload_id = secrets.token_hex(16)
        room.approval_key = key
        for k, v in metadata.items():
            setattr(room, k, v)
        db.add(UsedApproval(room_id=room_id, key_digest=key))
        response.status_code = 201
        return state(room, role)


def check_upload(room: Room, upload_id: str):
    if room.upload_id != upload_id or room.state not in ("uploading", "ready"):
        raise inaccessible()


def offsets(room: Room):
    return {"Upload-Offset": str(room.offset), "Upload-Length": str(room.size)}


@router.head("/uploads/{upload_id}")
def resume(room_id: str, upload_id: str, request: Request):
    with access(request, room_id, "guest") as (_, room, _role):
        check_upload(room, upload_id)
        return Response(status_code=200, headers=offsets(room))


def append(db: Session, room: Room, data: bytes):
    # Packed blocks also bound row count when a client sends many tiny parts.
    while data:
        base = room.offset // SEGMENT * SEGMENT
        used = room.offset - base
        part = data[: SEGMENT - used]
        if used:
            block = db.get(Block, (room.id, base))
            if not block or len(block.data) != used:
                raise HTTPException(503, "Upload storage is inconsistent. Discard this upload.")
            block.data += part
        else:
            db.add(Block(room_id=room.id, start_byte=base, data=part))
        room.offset += len(part)
        data = data[len(part) :]


@router.patch("/uploads/{upload_id}", status_code=204)
def patch(
    room_id: str, upload_id: str, request: Request, chunk: Annotated[bytes, Body(media_type=PATCH_TYPE)]
):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != PATCH_TYPE:
        raise HTTPException(415, "Expected application/offset+octet-stream.")
    raw = request.headers.getlist("upload-offset")
    if len(raw) != 1 or not re.fullmatch("[0-9]{1,9}", raw[0]) or len(chunk) == 0:
        raise HTTPException(422, "Send a valid Upload-Offset and a non-empty block.")
    with access(request, room_id, "guest", write=True) as (db, room, _role):
        check_upload(room, upload_id)
        if room.state != "uploading" or int(raw[0]) != room.offset:
            raise HTTPException(409, "Read the current offset before resuming.", headers=offsets(room))
        if len(chunk) > SEGMENT or room.offset + len(chunk) > room.size:
            raise HTTPException(413, "Block exceeds the approved length.")
        append(db, room, chunk)
        return Response(status_code=204, headers=offsets(room))


def read(db: Session, room: Room, start: int, end: int) -> bytes:
    first = start // SEGMENT * SEGMENT
    query = (
        select(Block.data)
        .where(Block.room_id == room.id, Block.start_byte >= first, Block.start_byte < end)
        .order_by(Block.start_byte)
    )
    data = b"".join(db.scalars(query))[start - first : end - first]
    if len(data) != end - start:
        raise HTTPException(503, "Incomplete storage. Retry shortly.")
    return data


def verify_media(data: bytes, mime: str):
    try:
        result = subprocess.run(
            [sys.executable, "-I", str(Path(__file__).with_name("inspect_clip.py")), mime],
            input=data,
            env={"LANG": "C.UTF-8"},
            check=False,
            timeout=8,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except (OSError, subprocess.TimeoutExpired):
        raise HTTPException(503, "Clip verification is unavailable. Try again.") from None
    if result.returncode not in (0, 1):
        raise HTTPException(503, "The media inspector stopped unexpectedly. Retry shortly.")
    if result.returncode:
        raise HTTPException(
            422, "Expected a newly encoded, silent five-second MP4 or WebM without source tags."
        )


@router.post("/uploads/{upload_id}/complete")
def complete(room_id: str, upload_id: str, request: Request):
    if not inspectors.acquire(timeout=3):
        raise HTTPException(503, "Clip verification is busy. Retry shortly.", headers={"Retry-After": "2"})
    try:
        # A complete byte sequence is immutable. Release the read lock during media inspection,
        # then recheck the same upload ID and expiry before committing the result.
        with access(request, room_id, "guest") as (db, room, role):
            check_upload(room, upload_id)
            if room.state == "ready":
                return state(room, role)
            if room.offset != room.size:
                raise conflict("Finish sending the excerpt before completing.")
            data = read(db, room, 0, room.size)
            mime = room.mime
            expected = room.sha256
        if not hmac.compare_digest(sha256(data).hexdigest(), expected):
            raise HTTPException(
                422, "The received bytes differ from the approved file. Discard and try again."
            )
        verify_media(data, mime)
        with access(request, room_id, "guest", write=True) as (_, room, role):
            check_upload(room, upload_id)
            if room.state != "ready":
                room.delivery_id = secrets.token_hex(16)
                room.state = "ready"
            return state(room, role)
    finally:
        inspectors.release()


@router.delete("/uploads/{upload_id}", status_code=204)
def discard(room_id: str, upload_id: str, request: Request):
    with access(request, room_id, "guest", write=True) as (db, room, _role):
        check_upload(room, upload_id)
        if room.state != "uploading":
            raise conflict("Withdraw the room to delete a completed delivery.")
        db.execute(delete(Block).where(Block.room_id == room_id))
        room.reset_upload()
    return Response(status_code=204)


def bounds(value: str, size: int) -> tuple[int, int]:
    error = HTTPException(416, "Unsupported byte range.", headers={"Content-Range": f"bytes */{size}"})
    m = re.fullmatch(r"bytes=([0-9]{0,16})-([0-9]{0,16})", value.strip(), flags=re.IGNORECASE)
    if not m or not (m[1] or m[2]):
        raise error
    if not m[1]:
        low, high = max(0, size - int(m[2])), size
    else:
        low, high = int(m[1]), min(size, int(m[2]) + 1) if m[2] else size
    if low >= high:
        raise error
    return low, high


@router.get("/delivery")
def delivery(room_id: str, request: Request):
    with access(request, room_id, "owner") as (db, room, _role):
        if room.state != "ready":
            raise conflict("No approved delivery yet.")
        values = request.headers.getlist("range")
        if len(values) > 1:
            raise HTTPException(
                416, "One range at a time.", headers={"Content-Range": f"bytes */{room.size}"}
            )
        etag = f'"{room.sha256}"'
        partial = bool(values) and request.headers.get("if-range", etag) == etag
        low, high = bounds(values[0], room.size) if partial else (0, room.size)
        suffix = "mp4" if room.mime == "video/mp4" else "webm"
        headers = {
            "Accept-Ranges": "bytes",
            "ETag": etag,
            "Content-Disposition": f'attachment; filename="other-angle.{suffix}"',
        }
        if partial:
            headers["Content-Range"] = f"bytes {low}-{high - 1}/{room.size}"
        return Response(
            read(db, room, low, high),
            status_code=206 if partial else 200,
            media_type=room.mime,
            headers=headers,
        )
