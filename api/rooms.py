"""Role-scoped room operations. Every decision is made inside its database transaction."""

import hmac
import re
import secrets
from contextlib import contextmanager

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import func, select

from .database import Creation, Room
from .schema import (
    NewRoom,
    Replacement,
    Revision,
    check_revision,
    conflict,
    digest,
    idempotency,
    inaccessible,
    issue,
    state,
)

router = APIRouter(prefix="/api/rooms")


def credential(request: Request):
    auth = request.headers.getlist("authorization")
    match = (
        re.fullmatch(r"Bearer ([a-zA-Z0-9_-]{43})", auth[0], flags=re.IGNORECASE | re.ASCII)
        if len(auth) == 1
        else None
    )
    if not match:
        raise inaccessible()
    return digest(match[1].encode())


@contextmanager
def access(
    request: Request, room_id: str, role: str | None = None, *, write: bool = False, reserve: bool = False
):
    tag = credential(request)
    if not re.fullmatch("[a-f0-9]{32}", room_id):
        raise inaccessible()
    ctx = request.app.state
    with ctx.db.transaction(write=write) as db:
        if reserve:
            ctx.db.lock_capacity(db)
        query = select(Room).where(Room.id == room_id).with_for_update(read=not write)
        room = db.scalar(query)
        if room is None:
            raise inaccessible()
        owner = hmac.compare_digest(tag, room.owner)
        guest = hmac.compare_digest(tag, room.guest)
        if not (owner or guest):
            raise inaccessible()
        actual = "owner" if owner else "guest"
        if role and role != actual:
            raise HTTPException(403, "This action belongs to the other person.")
        if room.expires <= ctx.now():
            raise HTTPException(410, "This invitation has expired.")
        yield db, room, actual


@router.post("")
def create(request: Request, body: NewRoom, response: Response):
    key = idempotency(request)
    packet = body.decode()
    body_digest = digest(packet + body.ttl_minutes.to_bytes(2, "little"))
    ctx = request.app.state
    config = ctx.config
    with ctx.db.transaction(write=True) as db:
        ctx.db.lock_capacity(db)
        now = ctx.now()
        old = db.get(Creation, key)
        if old is not None:
            if old.body_digest != body_digest:
                raise conflict("This key was used for a different request.")
            room = db.get(Room, old.room_id, with_for_update={"read": True})
            if room is None or room.expires <= now:
                raise HTTPException(410, "This creation request has ended.")
            owner = issue(ctx.secret, room.id, key, "owner")
            guest = issue(ctx.secret, room.id, key, "guest")
            if not hmac.compare_digest(room.owner, digest(owner.encode())):
                raise conflict("The server key changed. Start a new room.")
            response.status_code = 200
        else:
            recent = db.scalar(
                select(func.count()).select_from(Creation).where(Creation.created > now - 60)
            )
            active = db.scalar(select(func.count()).select_from(Room).where(Room.expires > now))
            if recent >= config.creates_per_minute or active >= config.max_rooms:
                raise HTTPException(
                    429, "No room capacity right now. Try again shortly.", headers={"Retry-After": "60"}
                )
            room_id = secrets.token_hex(16)
            owner = issue(ctx.secret, room_id, key, "owner")
            guest = issue(ctx.secret, room_id, key, "guest")
            room = Room(
                id=room_id,
                owner=digest(owner.encode()),
                guest=digest(guest.encode()),
                packet=packet,
                expires=now + body.ttl_minutes * 60,
            )
            db.add_all(
                [
                    room,
                    Creation(
                        key_digest=key,
                        body_digest=body_digest,
                        created=now,
                        room_id=room_id,
                        forget=now + 86400,
                    ),
                ]
            )
            db.flush()
            response.status_code = 201
        return {**state(room, "owner"), "owner_token": owner, "guest_token": guest}


@router.get("/{room_id}")
def status(room_id: str, request: Request):
    with access(request, room_id) as (_, room, role):
        return state(room, role)


@router.get("/{room_id}/request")
def read_packet(room_id: str, request: Request):
    with access(request, room_id) as (_, room, _role):
        return Response(
            room.packet, media_type="application/octet-stream", headers={"ETag": f'"{room.revision}"'}
        )


@router.put("/{room_id}/request")
def update_packet(room_id: str, request: Request, body: Replacement):
    with access(request, room_id, "owner", write=True) as (_, room, role):
        check_revision(room, body.revision)
        if room.state not in ("waiting", "declined"):
            raise conflict("An excerpt has already been approved.")
        room.packet = body.decode()
        room.revision += 1
        room.state = "waiting"
        return state(room, role)


@router.post("/{room_id}/decline")
def decline(room_id: str, request: Request, body: Revision):
    with access(request, room_id, "guest", write=True) as (_, room, role):
        check_revision(room, body.revision)
        if room.state not in ("waiting", "declined"):
            raise conflict()
        room.state = "declined"
        return state(room, role)


@router.delete("/{room_id}", status_code=204)
def revoke(room_id: str, request: Request):
    with access(request, room_id, write=True) as (db, room, _role):
        db.delete(room)
    return Response(status_code=204)
