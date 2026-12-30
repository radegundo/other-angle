import subprocess
from urllib.parse import urlparse

import imageio_ffmpeg
import pytest
from playwright.sync_api import expect

from tests.browser.ui import (
    DEMO,
    FIXTURE,
    PORTABLE,
    ROOT,
    button,
    click,
    decode,
    play_demo,
    save,
    scrub,
    see,
    snap,
)


def local(page):
    external = []
    page.on(
        "request",
        lambda r: (
            external.append(urlparse(r.url).scheme) if r.url.startswith(("http:", "https:")) else None
        ),
    )
    page.context.set_offline(True)
    page.goto(PORTABLE.as_uri())
    expect(page.get_by_role("heading", level=1)).to_contain_text("Artemis I")
    return external


def test_portable_and_practice_cases(pages):
    page = pages(390, 844)
    out = local(page)
    snap(page, "offline-home")
    play_demo(page)
    expect(button(page, "Clear match")).to_have_attribute("aria-pressed", "true")
    a, b = scrub(page)
    assert abs(a - 2.34) < 0.005 and abs((b - a) - 7.34) < 0.005
    click(page, "Camera B")
    assert button(page, "Camera B").get_attribute("aria-pressed") == "true"
    assert abs(page.locator("video").last.evaluate("v=>v.currentTime") - b) < 0.005
    click(page, "Camera A")
    click(page, "Split")
    snap(page, "offline-demo")
    click(page, "Repeated sound")
    see(page, ".choices")
    expect(button(page, "Repeated sound")).to_have_attribute("aria-pressed", "true")
    assert page.locator(".choices button").count() == 2
    assert not page.locator(".found").count()
    options = page.locator(".choices small").all_inner_texts()
    assert sorted(x.split(" ")[0] for x in options) == ["00:02.34", "00:16.34"]
    page.locator(".choices button").last.click()
    expect(page.locator(".found")).to_contain_text("Your selection")
    click(page, "No overlap")
    expect(page.locator("h1")).to_have_text("No clear match")
    expect(button(page, "No overlap")).to_have_attribute("aria-pressed", "true")
    assert not page.locator("video").count()
    assert not button(page, "Export five seconds").count()
    click(page, "Clear match")
    see(page, ".match-info")
    assert not out


def test_request_file_round_trip_and_multiple_candidates(pages):
    p1, p2 = pages(), pages()
    outbound = [local(p1), local(p2)]
    p1.locator("#source-picker").set_input_files(DEMO / "launch_a.mp4")
    see(p1, ".trimmer")
    p1.get_by_label("Start of five-second moment").fill("0.2")
    expect(p1.locator(".timecode")).to_contain_text("00:00.20")
    with p1.expect_download() as grab:
        click(p1, "Save .angle request")
    data = grab.value.path().read_bytes()
    assert len(data) == 7144 and data[:8] == b"OAF1\xdf\x00 \x00"
    p2.locator("#request-picker").set_input_files(
        {"name": "moment.angle", "mimeType": "application/octet-stream", "buffer": data}
    )
    expect(button(p2, "Check my videos")).to_be_visible()
    p2.locator("#candidate-picker").set_input_files([DEMO / "miss.mp4", DEMO / "launch_b.mp4"])
    expect(p2.locator(".found")).to_contain_text("00:07.54")
    p2.locator("summary").click()
    expect(p2.locator("dd").first).to_have_text("2")
    assert outbound == [[], []]


def test_cross_language_packet_and_export_boundaries(pages):
    p = pages()
    outbound = local(p)
    p.locator("#request-picker").set_input_files(ROOT / "engine/vectors/seed.angle")
    expect(button(p, "Check my videos")).to_be_visible()
    p.locator("#candidate-picker").set_input_files(FIXTURE)
    expect(p.locator(".found")).to_contain_text("00:02.40")
    click(p, "Export five seconds")
    expect(p.locator("h1")).to_have_text("Review the exact clip", timeout=20000)
    expect(p.locator(".camera-id b")).to_have_text("B")
    expect(button(p, "Hear original")).to_have_count(0)
    decode(save(p), green=True)
    assert not outbound


def test_unreadable_inputs_and_local_recovery(pages):
    p = pages(320, 680, motion="reduce")
    local(p)
    p.locator("#request-picker").set_input_files(
        {"name": "bad.angle", "mimeType": "application/octet-stream", "buffer": b"bad"}
    )
    expect(p.get_by_role("alert")).to_contain_text("7,144")
    snap(p, "bad-packet")
    click(p, "Dismiss error")
    p.locator("#source-picker").set_input_files(
        {"name": "bad.mp4", "mimeType": "video/mp4", "buffer": b"invalid video"}
    )
    expect(p.get_by_role("alert")).to_contain_text("cannot open")
    click(p, "Dismiss error")
    p.locator("#source-picker").set_input_files(DEMO / "launch_a.mp4")
    see(p, ".trimmer")
    p.locator("#local-picker").set_input_files([DEMO / "launch_b.mp4", DEMO / "launch_b.mp4"])
    see(p, ".choices")
    assert p.locator(".choices button").count() == 2
    p.locator(".choices button").first.click()
    see(p, ".match-info")
    assert p.locator("video").first.evaluate("v=>v.paused")


@pytest.mark.parametrize("width", [320, 390, 768, 820, 1280, 1440])
def test_responsive_keyboard_and_dialog(pages, width):
    p = pages(width, 820)
    local(p)
    snap(p, "home-" + str(width))
    p.keyboard.press("Tab")
    expect(button(p, "Other Angle home")).to_be_focused()
    p.keyboard.press("Tab")
    expect(button(p, "Import video")).to_be_focused()
    p.keyboard.press("Tab")
    if width > 760:
        expect(button(p, "Open .angle")).to_be_focused()
        p.keyboard.press("Tab")
    expect(button(p, "How it works")).to_be_focused()
    p.keyboard.press("Enter")
    expect(p.get_by_role("dialog")).to_be_visible()
    p.keyboard.press("Escape")
    expect(p.get_by_role("dialog")).to_have_count(0)
    expect(button(p, "How it works")).to_be_focused()
    for _ in range(20):
        p.keyboard.press("Tab")
        if button(p, "Match by sound").evaluate("e=>e===document.activeElement"):
            break
    expect(button(p, "Match by sound")).to_be_focused()
    p.keyboard.press("Enter")
    see(p, ".match-info")
    snap(p, "result-" + str(width))
    if 761 <= width <= 1024:
        # Keep the inspector below both pictures on portrait tablets.
        screen = p.locator(".screens").bounding_box()
        assert screen["width"] >= width - 2
        assert p.locator(".panel").bounding_box()["y"] >= screen["y"] + screen["height"]
        for view in p.locator(".screens video").all():
            assert view.bounding_box()["width"] >= width / 2 - 2


def test_delayed_microphone_uses_video_timestamps(pages, tmp_path):
    # Rewrap one unmodified AAC stream 800 ms later in the same container.
    # This retains the exact audio samples and the encoder's priming packet.
    target = tmp_path / "late.mp4"
    source = DEMO / "launch_b.mp4"
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-loglevel",
            "error",
            "-i",
            source,
            "-itsoffset",
            "0.800",
            "-i",
            source,
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c",
            "copy",
            target,
        ],
        check=True,
    )
    page = pages()
    outbound = local(page)
    page.locator("#source-picker").set_input_files(DEMO / "launch_a.mp4")
    page.locator("#local-picker").set_input_files(target)
    expect(page.locator(".found")).to_contain_text("00:08.14")
    a, b = scrub(page)
    assert abs(b - a - 8.14) < 0.005
    click(page, "Your video")
    click(page, "Home")
    page.locator("#source-picker").set_input_files(target)
    page.get_by_label("Start of five-second moment").fill("8.14")
    page.locator("#local-picker").set_input_files(DEMO / "launch_a.mp4")
    expect(page.locator(".found")).to_contain_text("00:00.00")
    assert not outbound
