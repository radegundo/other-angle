"""One-shot demux of a bounded approved file. No file paths or URLs from participants."""

import io
import sys


def limit_resources():
    if sys.platform.startswith("linux"):
        import resource

        for kind, n in [
            (resource.RLIMIT_AS, 768 * 1024 * 1024),
            (resource.RLIMIT_CPU, 4),
            (resource.RLIMIT_CORE, 0),
            (resource.RLIMIT_FSIZE, 0),
        ]:
            resource.setrlimit(kind, (n, n))


def inspect(data: bytes, mime: str) -> bool:
    import av

    mp4 = mime == "video/mp4"
    if (mp4 and data[4:8] != b"ftyp") or (not mp4 and data[:4] != b"\x1a\x45\xdf\xa3"):
        return False
    options = {"protocol_whitelist": "pipe", "probesize": "4000000", "analyzeduration": "6000000"}
    if mp4:
        # Count actual packets even when a container asks the player to hide a lead-in.
        options.update(ignore_editlist="1", enable_drefs="0", use_absolute_path="0")
    with av.open(io.BytesIO(data), mode="r", format="mov" if mp4 else "matroska", options=options) as media:
        if len(media.streams) != 1 or len(media.streams.video) != 1:
            return False
        stream = media.streams.video[0]
        if stream.codec_context.name not in ({"h264"} if mp4 else {"vp8", "vp9"}):
            return False
        if not (1 <= stream.width <= 4096 and 1 <= stream.height <= 4096):
            return False
        for tags in (media.metadata, stream.metadata):
            if any(
                k.lower()
                not in {
                    "major_brand",
                    "minor_version",
                    "compatible_brands",
                    "encoder",
                    "handler_name",
                    "vendor_id",
                    "language",
                    "duration",
                    "creation_time",
                    "rotate",
                    "timecode_rate",
                }
                for k in tags
            ):
                return False
        starts = []
        last = 0.0
        for packet in media.demux(stream):
            if packet.size == 0:
                continue
            if (not starts and not packet.is_keyframe) or packet.pts is None or len(starts) >= 1200:
                return False
            t = float(packet.pts * packet.time_base)
            starts.append(t)
            last = max(last, t + float((packet.duration or 0) * packet.time_base))
        if not starts or not -0.05 <= min(starts) <= 0.25:
            return False
        # Container rounding, dropped first non-key frame, or an unspecified final frame duration.
        span = last - min(starts)
        return 4.75 <= span <= 5.12 and max(starts) - min(starts) < 5.05


if __name__ == "__main__":
    limit_resources()
    try:
        data = sys.stdin.buffer.read(33_554_433)
        good = len(data) <= 33_554_432 and inspect(data, sys.argv[1])
    except (ValueError, OSError, ArithmeticError, RuntimeError, TypeError):
        good = False
    sys.exit(0 if good else 1)
