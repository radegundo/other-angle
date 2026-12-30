"""Test the portable editor against presentation timestamps and rendered video."""

import pytest
from playwright.sync_api import expect

from tests.browser.ui import PORTABLE, button, click, play_demo


def open_editor(page):
    page.context.set_offline(True)
    page.goto(PORTABLE.as_uri())
    expect(button(page, "Next frame")).to_be_enabled()
    expect(page.locator(".timer")).to_have_attribute("data-frame", "70")


def times(page):
    page.wait_for_function(
        """() => [...document.querySelectorAll('video')].every(v => v.readyState >= 2 && !v.seeking)"""
    )
    return page.locator("video").evaluate_all("vs => vs.map(v => v.currentTime)")


def test_same_instant_across_angles_and_actual_frames(pages):
    p = pages()
    open_editor(p)
    assert times(p) == pytest.approx([70 / 30], abs=0.001)
    click(p, "Next frame")
    assert times(p) == pytest.approx([71 / 30], abs=0.001)
    p.keyboard.press("ArrowLeft")
    assert times(p) == pytest.approx([70 / 30], abs=0.001)
    play_demo(p)
    expect(button(p, "Next frame")).to_be_enabled()
    for key, name in (("2", "Camera B"), ("1", "Camera A"), ("3", "Split")):
        p.keyboard.press(key)
        expect(button(p, name)).to_have_attribute("aria-pressed", "true")
        assert times(p) == pytest.approx([70 / 30, 70 / 30 + 7.34], abs=0.001)
    # B is offset by a fractional frame, so its jog points differ from A.
    click(p, "Isolate track B")
    expect(button(p, "Next frame")).to_be_enabled()
    click(p, "Next frame")
    assert times(p) == pytest.approx([291 / 30 - 7.34, 291 / 30], abs=0.001)
    position = p.get_by_label("Replay position")
    position.press("Home")
    expect(button(p, "Previous frame")).to_be_disabled()
    position.press("ArrowRight")
    assert times(p) == pytest.approx([221 / 30 - 7.34, 221 / 30], abs=0.001)
    position.press("End")
    expect(button(p, "Next frame")).to_be_disabled()
    assert times(p) == pytest.approx([4.999, 12.339], abs=0.001)
    position.press("ArrowLeft")
    assert times(p) == pytest.approx([369 / 30 - 7.34, 369 / 30], abs=0.001)


def test_silent_default_and_background_reset(pages):
    p = pages()
    open_editor(p)
    play_demo(p)
    expect(button(p, "Play")).to_be_enabled()
    videos = p.locator("video")
    assert videos.evaluate_all("vs => vs.map(v => v.muted)") == [True, True]
    p.keyboard.press("m")
    expect(button(p, "Mute original")).to_be_visible()
    assert videos.evaluate_all("vs => vs.map(v => v.muted)") == [False, True]
    click(p, "Playback speed 1 times")
    click(p, "Play")
    p.wait_for_function(
        "() => [...document.querySelectorAll('video')].every(v => !v.paused && v.playbackRate===0.5)"
    )
    # Chromium normally pretends every automated tab is focused.
    cdp = p.context.new_cdp_session(p)
    cdp.send("Emulation.setFocusEmulationEnabled", {"enabled": False})
    second = p.context.new_page()
    second.bring_to_front()
    p.wait_for_function("() => !document.hasFocus()")
    p.bring_to_front()
    expect(button(p, "Hear original")).to_be_visible()
    expect(button(p, "Play")).to_be_enabled()
    assert videos.evaluate_all("vs => vs.every(v => v.paused && v.muted)")
