"""Record the five-second offline sample for the README, using only the actual editor."""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import expect, sync_playwright

from tests.browser.ui import PORTABLE, button, click, play_demo, scrub


def capture(frames):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        try:
            page = browser.new_page(offline=True, viewport={"width": 1200, "height": 768})
            page.goto(PORTABLE.as_uri())
            play_demo(page)
            page.evaluate("document.fonts.ready")
            page.wait_for_function(
                """() => document.querySelectorAll('canvas.filmstrip[data-ready="true"]').length === 2"""
            )
            assert page.evaluate("document.documentElement.scrollHeight <= innerHeight")
            cuts = {0: "Camera A", 24: "Split", 48: "Camera B", 65: "Split"}
            for frame in range(75):
                if frame in cuts:
                    click(page, cuts[frame])
                    expect(button(page, cuts[frame])).to_have_attribute("aria-pressed", "true")
                    page.mouse.move(0, 0)
                at = (frame * 1000 + 14) // 15 / 1000
                a, b = scrub(page, at)
                assert abs(a - at) < 0.002 and abs(b - a - 7.34) < 0.002
                page.screenshot(path=frames / f"{frame:02d}.png", animations="disabled")
        finally:
            browser.close()


def render(frames, output):
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-nostdin",
            "-loglevel",
            "error",
            "-y",
            "-framerate",
            "15",
            "-i",
            frames / "%02d.png",
            "-c:v",
            "libwebp_anim",
            "-quality",
            "84",
            "-loop",
            "0",
            "-threads",
            "2",
            output,
        ],
        check=True,
        timeout=120,
    )
    print(f"Recorded 75 editor frames in {output.name} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("docs/angle-switch.webp")
    with tempfile.TemporaryDirectory() as work:
        capture(Path(work))
        render(Path(work), target)
