"""Test the portable editor against presentation timestamps and rendered video."""

import io
import subprocess
from itertools import pairwise

import av
import imageio_ffmpeg
import numpy as np
import pytest
from playwright.sync_api import expect

from tests.browser.ui import DEMO, PORTABLE, button, click, decode, play_demo, save, snap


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


def test_selection_drag_preserves_grab_point_and_fine_adjustment(pages):
    p = pages()
    open_editor(p)
    click(p, "Edit selection")
    slider = p.get_by_label("Start of five-second moment")
    expect(slider).to_be_enabled()
    rect = slider.bounding_box()
    # The window is 5/6 of the sample. Grab near its right edge, then drag
    # one tenth of the entire six-second waveform to move it by 600 ms.
    p.mouse.move(rect["x"] + rect["width"] * 0.73, rect["y"] + rect["height"] * 0.5)
    p.mouse.down()
    expect(slider).to_have_value("0")
    p.mouse.move(rect["x"] + rect["width"] * 0.83, rect["y"] + rect["height"] * 0.5, steps=7)
    p.mouse.up()
    expect(slider).to_have_value("0.6")
    slider.press("ArrowRight")
    expect(slider).to_have_value("0.62")
    assert times(p) == pytest.approx([0.62], abs=0.001)
    click(p, "Start 0.1 seconds earlier")
    expect(slider).to_have_value("0.52")
    expect(p.locator(".timecode")).to_contain_text("00:00.52")
    slider.press("End")
    expect(slider).to_have_value("1")
    expect(button(p, "Start 0.1 seconds later")).to_be_disabled()


def test_touch_drag_and_seek_outside_selection(pages):
    p = pages(390, 844)
    open_editor(p)
    click(p, "Edit selection")
    slider = p.get_by_label("Start of five-second moment")
    expect(slider).to_be_enabled()
    rect = slider.bounding_box()
    cdp = p.context.new_cdp_session(p)

    def touch(action, frac):
        points = (
            []
            if frac is None
            else [{"x": rect["x"] + frac * rect["width"], "y": rect["y"] + rect["height"] / 2}]
        )
        cdp.send("Input.dispatchTouchEvent", {"type": action, "touchPoints": points})

    touch("touchStart", 0.4)
    touch("touchMove", 0.46)
    touch("touchMove", 0.525)
    touch("touchEnd", None)
    assert float(slider.input_value()) == pytest.approx(0.75, abs=0.022)
    p.touchscreen.tap(rect["x"] + 3, rect["y"] + rect["height"] / 2)
    expect(slider).to_have_value("0")
    p.touchscreen.tap(rect["x"] + rect["width"] - 3, rect["y"] + rect["height"] / 2)
    expect(slider).to_have_value("1")


def test_preserve_separate_source_positions_before_sync(pages):
    p = pages()
    open_editor(p)
    pos = p.get_by_label("Replay position")
    pos.fill("3.4")
    p.get_by_text("VAB roof", exact=True).click()
    expect(p.locator(".camera-id b")).to_have_text("B")
    expect(pos).to_be_enabled()
    pos.fill("10.98")
    p.locator(".source-row").filter(has_text="Pad 933").click()
    expect(p.locator(".camera-id b")).to_have_text("A")
    expect(pos).to_be_enabled()
    assert times(p) == pytest.approx([3.4], abs=0.001)
    p.locator(".source-row").filter(has_text="VAB roof").click()
    expect(p.locator(".camera-id b")).to_have_text("B")
    expect(pos).to_be_enabled()
    assert times(p) == pytest.approx([10.98], abs=0.001)
    play_demo(p)
    expect(button(p, "Next frame")).to_be_enabled()
    assert times(p) == pytest.approx([3.4, 10.74], abs=0.001)


def test_vertical_variable_rate_footage(pages, tmp_path):
    """Retain the camera audio but give each track irregular frame intervals."""
    sources = []
    for name in ("launch_a", "launch_b"):
        target = tmp_path / (name + ".mp4")
        subprocess.run(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-loglevel",
                "error",
                "-i",
                DEMO / (name + ".mp4"),
                "-vf",
                "crop=396:704,scale=180:320,setsar=1,select='not(mod(n,2))+not(mod(n,5))'",
                "-fps_mode",
                "vfr",
                "-c:v",
                "libx264",
                "-threads",
                "2",
                "-preset",
                "veryfast",
                "-c:a",
                "copy",
                target,
            ],
            check=True,
        )
        sources.append(target)

    with av.open(sources[0]) as media:
        timestamps = [float(f.pts * f.time_base) for f in media.decode(video=0)]
    assert len({round(b - a, 3) for a, b in pairwise(timestamps)}) >= 2
    p = pages(390, 844)
    open_editor(p)
    p.locator("#source-picker").set_input_files(sources[0])
    expect(p.locator(".trimmer")).to_be_visible()
    expect(button(p, "Next frame")).to_be_enabled()
    snap(p, "portrait-vfr")
    screen = p.locator(".screens")
    assert screen.bounding_box()["height"] > 390
    for target in timestamps[1:8]:
        click(p, "Next frame")
        assert times(p) == pytest.approx([target], abs=0.001)
    p.locator("#local-picker").set_input_files(sources[1])
    expect(p.locator(".found")).to_contain_text("00:07.34")
    expect(button(p, "Next frame")).to_be_enabled()
    snap(p, "portrait-compare")
    assert screen.evaluate("e=>getComputedStyle(e).flexDirection") == "row"
    assert screen.bounding_box()["height"] > 330
    click(p, "Camera B")
    assert screen.bounding_box()["height"] > 390
    click(p, "Export five seconds")
    expect(p.get_by_role("heading", level=1)).to_have_text("Review the exact clip", timeout=25000)
    expect(button(p, "Next frame")).to_be_enabled()
    assert p.locator("video").evaluate("v=>[v.videoWidth,v.videoHeight,v.muted]") == [180, 320, True]


def test_imported_shot_is_not_mislabeled_as_a_sample(pages):
    p = pages()
    open_editor(p)
    click(p, "Edit selection")
    p.locator("#local-picker").set_input_files(DEMO / "launch_b.mp4")
    expect(p.locator(".found")).to_contain_text("00:07.34")
    expect(p.locator(".work-nav .stamp")).to_have_text("Camera A · NASA")
    expect(p.locator(".view-b .cam-label")).to_contain_text("Other angle")
    expect(p.locator(".practice [aria-pressed=true]")).to_have_count(0)


def test_direct_time_entry_clamps_to_full_clip_and_can_cancel(pages):
    p = pages(320, 680)
    open_editor(p)
    p.locator("#source-picker").set_input_files(DEMO / "launch_b.mp4")
    p.get_by_role("button", name="Edit start time").click()
    cue = p.get_by_role("textbox", name="Start time", exact=True)
    expect(cue).to_be_focused()
    cue.fill("00:09.10")
    expect(cue).to_have_attribute("aria-invalid", "true")
    expect(button(p, "Apply start time")).to_be_disabled()
    cue.fill("00:07.33")
    expect(p.locator("#cue-help")).to_contain_text("00:07.34")
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    cue.press("Enter")
    expect(p.get_by_role("button", name="Edit start time")).to_be_focused()
    expect(p.locator(".timecode")).to_contain_text("00:07.34")
    expect(button(p, "Play")).to_be_enabled()
    assert times(p) == pytest.approx([7.34], abs=0.001)
    p.get_by_role("button", name="Edit start time").click()
    cue.fill("2,36")
    cue.press("Escape")
    expect(p.locator(".timecode")).to_contain_text("00:07.34")
    assert p.get_by_label("Start of five-second moment").input_value() == "7.34"


def test_rotated_quicktime_export_uses_display_orientation_and_strips_tags(pages, tmp_path):
    """Phone footage can store sideways pixels with a display matrix and a location."""
    encoder = imageio_ffmpeg.get_ffmpeg_exe()
    coded = tmp_path / "sideways.mp4"
    source = tmp_path / "portrait.mov"
    subprocess.run(
        [
            encoder,
            "-loglevel",
            "error",
            "-i",
            DEMO / "launch_b.mp4",
            "-vf",
            "crop=404:720,scale=360:640,setsar=1,transpose=clock",
            "-c:v",
            "libx264",
            "-threads",
            "2",
            "-preset",
            "veryfast",
            "-c:a",
            "copy",
            coded,
        ],
        check=True,
    )
    subprocess.run(
        [
            encoder,
            "-loglevel",
            "error",
            "-display_rotation",
            "90",
            "-i",
            coded,
            "-c",
            "copy",
            "-movflags",
            "use_metadata_tags",
            "-metadata",
            "com.apple.quicktime.location.ISO6709=+00.0000+000.0000/",
            "-metadata",
            "title=test-camera-private-tag",
            source,
        ],
        check=True,
    )
    with av.open(source) as original:
        assert original.metadata["title"] == "test-camera-private-tag"
        assert "com.apple.quicktime.location.ISO6709" in original.metadata
        shot = next(f for f in original.decode(video=0) if f.time >= 10)
        assert (shot.width, shot.height, shot.rotation) == (640, 360, 90)
        target = np.rot90(shot.reformat(width=64, height=36, format="rgb24").to_ndarray()).astype(float)
    p = pages(390, 844)
    open_editor(p)
    p.locator("#source-picker").set_input_files(DEMO / "launch_a.mp4")
    p.locator("#local-picker").set_input_files(source)
    expect(p.locator(".found")).to_contain_text("00:07.34")
    click(p, "Export five seconds")
    expect(p.get_by_role("heading", level=1)).to_have_text("Review the exact clip", timeout=25000)
    data = save(p)
    decode(data)
    for private in (b"com.apple.quicktime.location", b"+00.0000+000.0000/", b"test-camera-private-tag"):
        assert private not in data
    with av.open(io.BytesIO(data)) as result:
        picture = next(f for f in result.decode(video=0) if f.time >= 80 / 30)
        assert (picture.width, picture.height, picture.rotation) == (360, 640, 0)
        pixels = picture.reformat(width=36, height=64, format="rgb24").to_ndarray()
        error = np.mean(np.abs(target - pixels))
        assert error < 10 and error < np.mean(np.abs(target[::-1, ::-1] - pixels)) / 3, error
