import base64
import hashlib
import json
from urllib.parse import urlparse

from playwright.sync_api import expect

from tests.browser.ui import (
    click,
    create_demo,
    decode,
    join,
    review,
    save,
    scrub,
    see,
    snap,
    video_hash,
)


def test_exchange_and_withdrawal(pages, site):
    owner = pages()
    guest = pages(390, 844)
    writes = []
    contacted = set()
    status = []

    def trace(req):
        loc = urlparse(req.url)
        if loc.scheme not in ("http", "https"):
            return
        contacted.add(loc.netloc)
        if not loc.path.startswith("/api/"):
            return
        assert not loc.fragment and not loc.query
        if req.method in {"POST", "PUT", "PATCH", "DELETE"}:
            body = req.post_data_buffer or b""
            writes.append((req.method, loc.path.split("/")[-1] if req.method != "PATCH" else "bytes", body))

    for page in [owner, guest]:
        page.on("request", trace)
        page.on("response", lambda r: status.append(r.status) if "/api/" in r.url else None)
    link = create_demo(owner, site)
    assert len(writes) == 1 and writes[0][:2] == ("POST", "rooms")
    body = json.loads(writes[0][2])
    assert set(body) == {"packet", "ttl_minutes"} and len(base64.b64decode(body["packet"])) == 7144
    snap(owner, "room-waiting")
    join(guest, link)
    snap(guest, "guest-inbox")
    review(guest)
    snap(guest, "guest-preview")
    assert not site.patches
    assert len(writes) == 1, "No video or approval may leave the guest before confirmation."
    before = video_hash(guest)
    click(guest, "Approve and send")
    expect(guest.get_by_text("Clip delivered", exact=True)).to_be_visible(timeout=20000)
    snap(guest, "guest-delivered")
    assert writes[1][:2] == ("POST", "uploads")
    approval = json.loads(writes[1][2])
    assert set(approval) == {"sha256", "size", "mime", "start_ms", "duration_ms", "revision"}
    assert approval["start_ms"] == 7340 and approval["duration_ms"] == 5000 and approval["sha256"] == before
    content = b"".join(site.patches)
    assert len(content) == approval["size"] and hashlib.sha256(content).hexdigest() == before
    assert writes[-1][:2] == ("POST", "complete")
    click(owner, "Verify and open clip")
    see(owner, ".verified")
    expect(owner.locator("video")).to_have_count(2)
    positions = scrub(owner)
    assert all(abs(n - 2.34) < 0.005 for n in positions), positions
    snap(owner, "owner-replay")
    assert video_hash(owner) == before
    received = save(owner)
    assert decode(received) == before
    assert contacted == {urlparse(site).netloc}
    assert all(200 <= code < 300 for code in status), status
    click(guest, "Withdraw clip")
    click(guest, "Delete for both people")
    see(guest, ".finished")
    see(owner, ".finished")
    assert 404 in status
