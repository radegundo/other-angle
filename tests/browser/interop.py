"""Opt-in native Kotlin ↔ browser exercise. Supply a debug build and cached Gradle deps."""

import os
import select
import subprocess as sp
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import imageio_ffmpeg
from playwright.sync_api import expect

from tests.browser.test_recovery import drop_once
from tests.browser.ui import (
    DEMO,
    ROOT,
    button,
    check_practice_view,
    click,
    create_demo,
    decode,
    join,
    review,
    save,
    see,
    video_hash,
)
from tools.exercise import silent


def classpath():
    build = ROOT / "android/app/build"
    java = next(build.glob("intermediates/javac/debug/**/classes/dev/otherangle/mobile/BuildConfig.class"))
    kotlin = build / "tmp/kotlin-classes/debug"
    assert (kotlin / "dev/otherangle/mobile/RoomApi.class").is_file()
    cache = Path(os.getenv("GRADLE_USER_HOME", Path.home() / ".gradle")) / "caches/modules-2/files-2.1"
    deps = [
        "org.json/json/20250107",
        "org.jetbrains.kotlin/kotlin-stdlib/2.1.20",
        "com.squareup.okhttp3/okhttp/4.12.0",
        "com.squareup.okio/okio-jvm/3.6.0",
    ]
    jars = [next((cache / d).glob("*/*.jar")) for d in deps]
    return os.pathsep.join(map(str, [java.parents[3], kotlin, *jars]))


def unpack_demo(folder):
    apk = ROOT / "android/app/build/outputs/apk/debug/app-debug.apk"
    with ZipFile(apk) as build:
        for which in ("a", "b"):
            name = "launch_" + which + ".mp4"
            assert build.read("res/raw/" + name) == (DEMO / name).read_bytes()
            # A host decoder supplies PCM to the unmodified Kotlin matcher.
            sp.run(
                [
                    imageio_ffmpeg.get_ffmpeg_exe(),
                    "-nostdin",
                    "-loglevel",
                    "error",
                    "-i",
                    DEMO / name,
                    "-vn",
                    "-ac",
                    "1",
                    "-ar",
                    "8000",
                    "-f",
                    "f32le",
                    folder / (which + ".f32"),
                ],
                check=True,
            )
    return silent(ROOT, folder / "approved.mp4")


@contextmanager
def peer(tmp, site):
    cp = classpath()
    sp.run(
        ["javac", "-proc:none", "-cp", cp, "-d", tmp, Path(__file__).with_name("KotlinPeer.java")],
        check=True,
    )
    program = sp.Popen(
        ["java", "-cp", cp + os.pathsep + str(tmp), "KotlinPeer", site.rstrip("/")],
        cwd=tmp,
        text=True,
        stdin=sp.PIPE,
        stdout=sp.PIPE,
    )

    def send(text):
        program.stdin.write(text + "\n")
        program.stdin.flush()

    def read():
        if not select.select([program.stdout], [], [], 40)[0]:
            raise TimeoutError("No reply from the local Kotlin peer")
        value = program.stdout.readline().strip()
        if not value:
            raise RuntimeError("The Kotlin peer stopped before replying")
        return value

    try:
        yield send, read
        assert program.wait(timeout=10) == 0
    finally:
        if program.poll() is None:
            program.kill()
        program.wait(timeout=10)
        program.stdin.close()
        program.stdout.close()


def test_both_directions_including_browser_recovery(site, pages, tmp_path):
    owner = pages()
    guest = pages(390, 844)
    native_file = unpack_demo(tmp_path)
    with peer(tmp_path, site) as (send, read):
        send(create_demo(owner, site))
        assert read() == "delivered 7340"
        click(owner, "Verify and open clip")
        see(owner, ".verified")
        check_practice_view(owner)
        assert decode(save(owner)) == sha256(native_file).hexdigest()
        send("revoke")
        link = read()
        if not link.startswith(site + "#join="):
            raise AssertionError("Unexpected peer origin")
        see(owner, ".finished")
        join(guest, link)
        review(guest)
        approved_hash = video_hash(guest)
        site.patches.clear()
        drop_once(guest, "PATCH")
        click(guest, "Approve and send")
        expect(button(guest, "Resume transfer")).to_be_visible(timeout=12000)
        expect(guest.get_by_role("alert")).to_contain_text("interrupted", timeout=12000)
        assert sum(map(len, site.patches)) == 131072
        guest.reload()
        click(guest, "Resume transfer")
        expect(guest.get_by_text("Clip delivered", exact=True)).to_be_visible(timeout=20000)
        send(approved_hash)
        assert read() == "verified"
        assert decode((tmp_path / "download.bin").read_bytes()) == approved_hash
        see(guest, ".finished")
