"""Regenerate the bundled viewer's initial frames and six-frame timeline strips."""
import argparse
import io
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT.parent / "web/public/demo"
OUTPUT = ROOT / "app/src/main/res/drawable-nodpi"


def extract(ffmpeg, movie, seconds, width):
    raw = subprocess.check_output([
        ffmpeg, "-loglevel", "error", "-threads", "1", "-i", str(movie),
        "-ss", f"{seconds:.6f}", "-frames:v", "1", "-vf", f"scale={width}:-1",
        "-f", "image2pipe", "-vcodec", "png", "-"
    ])
    return Image.open(io.BytesIO(raw)).convert("RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    ffmpeg = parser.parse_args().ffmpeg
    OUTPUT.mkdir(exist_ok=True, parents=True)
    for name, asset, start in [
        ("launch_a", "launch_a", 0), ("launch_b", "launch_b", 7.340),
        ("launch_b_head", "launch_b", 0),
    ]:
        movie = DEMO / f"{asset}.mp4"
        extract(ffmpeg, movie, start, 800).save(OUTPUT / f"{name}_preview.webp", quality=86)
        if name == "launch_b_head":
            extract(ffmpeg, movie, 70 / 30, 800).save(OUTPUT / f"{name}_selected.webp", quality=86)
        strip = Image.new("RGB", (6 * 128, 72))
        for i in range(6):
            frame = extract(ffmpeg, movie, start + (i + 0.5) * 5 / 6, 128)
            strip.paste(frame, (i * 128, 0))
        strip.save(OUTPUT / f"{name}_strip.webp", quality=82)


if __name__ == "__main__":
    main()
