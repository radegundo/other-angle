import json
import os
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect

from tests.browser.ui import (
    DEMO,
    button,
    check_practice_view,
    click,
    create_demo,
    decode,
    join,
    play_demo,
    read_link,
    review,
    save,
    scrub,
    see,
    snap,
    video_hash,
)


def drop_once(page, method):
    # Still sends the real request and allows the database transaction to commit.
    # Discard one response before the application can inspect its status or body.
    page.evaluate(
        """method=>{
        const original=window.fetch.bind(window)
        let lost=false
        window.fetch=async (url,options)=>{
          const response=await original(url,options)
          if(!lost&&options?.method===method&&response.ok){
            lost=true
            await response.arrayBuffer()
            throw new TypeError("Synthetic lost acknowledgement")
          }
          return response
        }
    }""",
        method,
    )


def capture_motion(page, name, frames):
    """Sample the two real browser windows for the optional walkthrough edit."""
    if os.getenv("OA_FILM_FRAMES") != "1":
        return
    assert os.getenv("OA_SCREENSHOTS")
    for frame in frames:
        # Round up to the nearest millisecond so a seek always reaches this frame.
        at = ((frame * 1000 + 29) // 30) / 1000
        positions = scrub(page, at)
        assert positions and all(abs(t - at) < 0.005 for t in positions)
        snap(page, f"{name}-{frame:03d}")


def test_lost_patch_ack_across_reload(pages, site):
    owner, guest = pages(1440, 810), pages(390, 844)
    offsets = []
    headers = []

    def record(req):
        if req.method == "PATCH":
            offsets.append(int(req.headers["upload-offset"]))
        if req.method == "POST" and urlparse(req.url).path.endswith("/uploads"):
            headers.append(sha256(req.headers["idempotency-key"].encode()).hexdigest())

    guest.on("request", record)
    owner.goto(site)
    click(owner, "Edit selection")
    expect(button(owner, "Create invite")).to_be_enabled()
    scrub(owner, 4.967)
    snap(owner, "walk-source")
    click(owner, "Create invite")
    join(guest, read_link(owner))
    snap(guest, "walk-inbox")
    click(guest, "Check demo video")
    expect(guest.locator(".found")).to_contain_text("00:07.34")
    scrub(guest)
    snap(guest, "walk-found")
    click(guest, "Prepare clip for review")
    expect(button(guest, "Approve and send")).to_be_enabled(timeout=25000)
    scrub(guest)
    snap(guest, "walk-review")
    capture_motion(guest, "review", range(30, 130))
    preview = video_hash(guest)
    drop_once(guest, "PATCH")
    click(guest, "Approve and send")
    expect(button(guest, "Resume transfer")).to_be_visible(timeout=12000)
    expect(guest.get_by_role("alert")).to_contain_text("interrupted")
    assert offsets == [0] and sum(map(len, site.patches)) == 131072
    snap(guest, "paused")
    guest.reload()
    expect(button(guest, "Resume transfer")).to_be_visible(timeout=12000)
    assert video_hash(guest) == preview
    expect(guest.get_by_role("progressbar")).to_have_attribute("value", "131072")
    snap(guest, "walk-resume")
    click(guest, "Resume transfer")
    expect(guest.get_by_text("Clip delivered", exact=True)).to_be_visible(timeout=16000)
    assert len(headers) == 2 and len(set(headers)) == 1
    assert offsets[1] == 131072 and sorted(set(offsets)) == offsets
    sent = b"".join(site.patches)
    assert sha256(sent).hexdigest() == preview
    click(owner, "Verify and open clip")
    see(owner, ".verified")
    assert video_hash(owner) == preview
    check_practice_view(owner)
    expect(owner.locator(".view-b .cam-label")).to_contain_text("Shared clip")
    snap(owner, "walk-replay")
    capture_motion(owner, "replay", range(70))
    scrub(owner)
    click(owner, "Camera B")
    assert abs(owner.locator("video").last.evaluate("v=>v.currentTime") - 2.34) < 0.005
    snap(owner, "walk-wide")
    capture_motion(owner, "replay", range(70, 90))
    snap(guest, "walk-delivered")
    if folder := os.getenv("OA_SCREENSHOTS"):
        # Save only the verified NASA sample export, sizes and offsets for the local film.
        media = save(owner)
        assert decode(media) == preview
        data = {"size": len(media), "offsets": offsets, "sha256": preview}
        (Path(folder) / "launch-approved.bin").write_bytes(media)
        (Path(folder) / "transfer.json").write_text(json.dumps(data))
    # Recovery file no longer exists after completion, including after reload.
    guest.reload()
    expect(guest.get_by_text("Clip delivered", exact=True)).to_be_visible(timeout=12000)
    assert not guest.locator("video").count()
    assert (
        guest.evaluate("""async()=>await new Promise((ok,no)=>{
        const req=indexedDB.open('other-angle-recovery')
        req.onerror=no
        req.onsuccess=()=>{const db=req.result;const count=db.transaction('pending').objectStore('pending').count()
          count.onsuccess=()=>{db.close();ok(count.result)}}
    })""")
        == 0
    )


def test_discard_interrupted_delivery(pages, site):
    owner, guest = pages(), pages()
    join(guest, create_demo(owner, site))
    review(guest)
    drop_once(guest, "PATCH")
    click(guest, "Approve and send")
    click(guest, "Discard transfer")
    expect(button(guest, "Check my videos")).to_be_visible()
    click(guest, "Decline request")
    expect(guest.get_by_text("The request was declined", exact=True)).to_be_visible()
    expect(owner.get_by_text("The request was declined", exact=True)).to_be_visible(timeout=9000)
    assert not button(owner, "Verify and open clip").count()


def test_revised_request_invalidates_open_review(pages, site):
    owner, guest = pages(), pages()
    link = create_demo(owner, site)
    join(guest, link)
    review(guest)
    click(owner, "Change moment")
    owner.get_by_label("Start of five-second moment").fill("0.2")
    click(owner, "Update moment")
    expect(owner.locator(".stamp")).to_contain_text("v2")
    expect(guest.locator(".stamp")).to_contain_text("v2", timeout=10000)
    assert not button(guest, "Approve and send").count()
    assert not site.patches
    assert read_link(owner) == link
    click(guest, "Check demo video")
    expect(guest.locator(".found")).to_contain_text("00:07.54")
    click(guest, "Decline request")
    expect(owner.get_by_text("The request was declined", exact=True)).to_be_visible(timeout=9000)
    click(owner, "Close room")
    click(owner, "Delete for both people")
    see(owner, ".finished")
    see(guest, ".finished")
    stranger = pages()
    stranger.goto(link)
    click(stranger, "Open request")
    expect(stranger.get_by_role("alert")).to_contain_text("unavailable")


def test_reconnect_after_owner_reload_and_reject_wrong_original(pages, site, tmp_path):
    # Drive both file pickers as ordinary users would. The sample shortcuts start at zero.
    owner, guest = pages(), pages(390, 844)
    source = tmp_path / "owner-private-name.mp4"
    alternate = tmp_path / "guest-private-name.mp4"
    source.write_bytes((DEMO / "launch_a.mp4").read_bytes())
    alternate.write_bytes((DEMO / "launch_b.mp4").read_bytes())
    leaks = []

    def trace(req):
        if not req.url.startswith(site):
            return
        fields = (req.url.encode(), str(req.headers).encode(), req.post_data_buffer or b"")
        if any(f.name.encode() in part for f in (source, alternate) for part in fields):
            leaks.append(req.method)

    owner.on("request", trace)
    guest.on("request", trace)
    owner.goto(site)
    owner.locator("#source-picker").set_input_files(source)
    owner.get_by_label("Start of five-second moment").fill("0.2")
    click(owner, "Create invite")
    link = read_link(owner)
    owner.reload()
    reconnect = owner.locator("#reconnect-picker")
    reconnect.set_input_files(DEMO / "miss.mp4")
    expect(owner.get_by_role("alert")).to_contain_text("does not reproduce")
    reconnect.set_input_files(source)
    see(owner, ".caption-line")
    assert not owner.get_by_role("alert").count()
    join(guest, link)
    guest.locator("#candidate-picker").set_input_files([DEMO / "miss.mp4", alternate])
    expect(guest.locator(".found")).to_contain_text("00:07.54")
    expect(guest.locator(".match-info strong")).to_have_text(alternate.name)
    click(guest, "Prepare clip for review")
    expect(button(guest, "Approve and send")).to_be_enabled(timeout=25000)
    assert not site.patches and not guest.get_by_role("checkbox", name="Pause after 128 KiB").count()
    sent = video_hash(guest)
    click(guest, "Approve and send")
    click(owner, "Verify and open clip")
    see(owner, ".verified")
    assert decode(save(owner)) == sent
    assert owner.locator("video").count() == 2
    expect(owner.locator(".view-b .cam-label")).to_contain_text("Shared clip")
    a, b = scrub(owner)
    assert abs(a - 2.54) < 0.005 and abs(b - 2.34) < 0.005
    assert not leaks


def test_offline_app_cache_excludes_private_routes(pages, site):
    page = pages(service_workers="allow")
    page.goto(site)
    page.evaluate("""() => Promise.race([navigator.serviceWorker.ready.then(()=>true),
      new Promise((_,no)=>setTimeout(()=>no(Error('Installation timeout')),12000))])""")
    play_demo(page)
    click(page, "Try with a friend")
    see(page, ".share")
    click(page, "Close room")
    click(page, "Delete for both people")
    see(page, ".finished")
    urls = page.evaluate("""async ()=>(await Promise.all((await caches.keys()).map(async key=>{
        const c=await caches.open(key)
        return (await c.keys()).map(r=>new URL(r.url).pathname)
    }))).flat()""")
    assert "/angle.wasm" in urls and "/demo/launch_b.mp4" in urls
    assert not any(path.startswith("/api") for path in urls)
    page.context.set_offline(True)
    page.reload()
    play_demo(page)


def test_interactive_rehearsal_resumes_in_a_separate_guest_tab(pages, site):
    owner = pages(1280, 900)
    owner.goto(site)
    play_demo(owner)
    click(owner, "Try with a friend")
    with owner.context.expect_page() as popup:
        click(owner, "Open demo in guest tab")
    guest = popup.value
    see(guest, ".input-label")
    assert "#" not in guest.url
    assert guest.evaluate("window.opener === null && sessionStorage.length===0")
    click(guest, "Open request")
    review(guest)
    guest.get_by_role("checkbox", name="Pause after 128 KiB").check()
    assert not site.patches
    before = video_hash(guest)
    click(guest, "Approve and send")
    expect(guest.get_by_text("Practice pause.", exact=False)).to_be_visible(timeout=12000)
    assert sum(map(len, site.patches)) == 131072
    expect(guest.get_by_role("progressbar")).to_have_attribute("value", "131072")
    guest.reload()
    expect(guest.get_by_role("progressbar")).to_have_attribute("value", "131072")
    click(guest, "Resume transfer")
    expect(guest.get_by_text("Clip delivered", exact=True)).to_be_visible(timeout=20000)
    assert sha256(b"".join(site.patches)).hexdigest() == before
    click(owner, "Verify and open clip")
    see(owner, ".verified")
    assert video_hash(owner) == before
    assert owner.evaluate("JSON.parse(sessionStorage.getItem('oa.session.v1')).role==='owner'")
    click(owner, "Close room")
    click(owner, "Delete for both people")
    see(owner, ".finished")
    see(guest, ".finished")
