import base64
import secrets
from pathlib import Path

PACKET = (Path(__file__).resolve().parents[1] / "engine/vectors/seed.angle").read_bytes()
ENCODED = base64.b64encode(PACKET).decode()


def key():
    return {"Idempotency-Key": secrets.token_urlsafe(24)}


def auth(new, role):
    return {"Authorization": "Bearer " + new[role + "_token"]}


def create(client, header=None, ttl=60):
    return client.post("/api/rooms", headers=header or key(), json={"packet": ENCODED, "ttl_minutes": ttl})


def opened(client):
    res = create(client)
    assert res.status_code == 201, res.text
    data = res.json()
    return "/api/rooms/" + data["id"], auth(data, "owner"), auth(data, "guest")
