"""Actions use public controls and media elements. Never log invitations or bearer headers."""

import hashlib
import io
import os
from pathlib import Path

import av
from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "web/public/demo"
FIXTURE = ROOT / "android/app/src/androidTest/assets/boundary.mp4"
PORTABLE = ROOT / "artifacts/OtherAngle-offline.html"


def button(page, label):
    return page.get_by_role("button", name=label, exact=True)


def click(page, label):
    button(page, label).click()


def see(page, selector):
    page.locator(selector).first.wait_for(timeout=20000)


def snap(page, name):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
    if root := os.getenv("OA_SCREENSHOTS"):
        out = Path(root)
        out.mkdir(parents=True, exist_ok=True)
        page.evaluate("document.fonts.ready")
        page.screenshot(
            path=out / (name + ".png"),
            full_page=True,
            animations="disabled",
            mask=[
                page.locator(".invite-box"),
                page.locator("input[type=password]"),
                page.locator("details code:visible"),
            ],
        )


def play_demo(page):
    click(page, "Try the demo")
    see(page, ".match-info")
    expect(page.locator(".found")).to_contain_text("00:07.34")


def create_demo(page, site):
    page.goto(site)
    play_demo(page)
    click(page, "Try with a friend")
    return read_link(page)


def read_link(page):
    click(page, "Show QR and link")
    see(page, ".qr")
    link = page.get_by_label("Private guest link").input_value()
    assert "/#join=" in link
    click(page, "Hide invitation")
    return link


def join(page, link):
    page.goto(link)
    see(page, ".input-label")
    assert "#" not in page.url
    click(page, "Open request")
    expect(button(page, "Check my videos")).to_be_visible(timeout=12000)


def review(page):
    click(page, "Check demo video")
    expect(page.locator(".found")).to_contain_text("00:07.34")
    click(page, "Prepare clip for review")
    expect(button(page, "Approve and send")).to_be_enabled(timeout=25000)


def video_hash(page):
    expect(page.get_by_label("Replay position")).to_be_enabled(timeout=12000)
    return page.locator("video").last.evaluate("""async el=>{
       const bytes=await (await fetch(el.src)).arrayBuffer()
       return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
    }""")


def save(page):
    with page.expect_download() as grab:
        page.get_by_role("button", name="Save five seconds").click()
    return grab.value.path().read_bytes()


def decode(data, green=False):
    with av.open(io.BytesIO(data)) as container:
        assert (
            len(container.streams) == 1
            and len(container.streams.video) == 1
            and not container.streams.audio
        )
        tags = {k.lower() for t in (container, container.streams[0]) for k in t.metadata}
        assert not tags.intersection(
            {"title", "location", "location-eng", "creation_time", "artist", "comment"}
        )
        assert abs(container.duration - 5_000_000) <= 40_000, container.duration
        frames = 0
        for frame in container.decode(video=0):
            assert -0.001 <= frame.time < 5
            if green:
                im = frame.to_ndarray(format="rgb24")
                r, g, b = map(int, im[im.shape[0] // 2, im.shape[1] // 2])
                assert g > max(r, b) + 35, (frames, r, g, b)
            frames += 1
        assert frames == 150
    return hashlib.sha256(data).hexdigest()


def scrub(page, t=2.34):
    expect(page.get_by_label("Replay position")).to_be_enabled()
    page.get_by_label("Replay position").fill(str(t))
    page.evaluate(
        """() => Promise.all([...document.querySelectorAll('video')].map(v=>!v.seeking?true:new Promise(r=>v.addEventListener('seeked',r,{once:true}))))"""
    )
    page.evaluate("() => new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok())))")
    return page.locator("video").evaluate_all("vs=>vs.map(v=>v.currentTime)")


def check_practice_view(page):
    # At t=2.34 the pole obscures the ball from A. The ball is visible above the rim from B.
    positions = scrub(page)
    assert len(positions) == 2 and all(abs(n - 2.34) < 0.005 for n in positions), positions
    counts = page.locator("video").evaluate_all("""vs=>vs.map(v=>{
        const c = document.createElement('canvas')
        c.width=720;c.height=526
        const ctx=c.getContext('2d')
        ctx.drawImage(v,0,0,c.width,c.height)
        const pixels=ctx.getImageData(0,0,720,229).data
        let n=0
        for(let i=0;i<pixels.length;i+=4)
          if(pixels[i]>150 && pixels[i]-pixels[i+1]>90 && pixels[i+2]<80) n++
        return n
    })""")
    assert counts[0] < 15 and counts[1] > 420, counts
