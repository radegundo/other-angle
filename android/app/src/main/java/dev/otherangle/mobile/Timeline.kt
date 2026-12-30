package dev.otherangle.mobile

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.os.Build
import java.util.Locale
import kotlin.math.*

internal const val CUT_MS = 5000
internal fun timecode(ms: Int) = String.format(Locale.ROOT, "%02d:%02d.%03d", ms / 60_000, ms / 1000 % 60, ms % 1000)

/** Media3 seeks in whole milliseconds. Round each sample start up, so the seek
 * lands on that frame even when its timestamp is between two milliseconds. */
internal fun frameStops(timestampsUs: List<Long>, startMs: Int): IntArray {
    val origin = startMs * 1000L
    return (listOf(0) + timestampsUs.asSequence().map { it - origin }
        .filter { it in 1 until CUT_MS * 1000L }.map { ((it + 999) / 1000).toInt() }
        .filter { it < CUT_MS }.toList()).distinct().sorted().toIntArray()
}

internal fun adjacentFrame(stops: IntArray, at: Int, forward: Boolean): Int {
    if (stops.size < 2) return (at + if (forward) 100 else -100).coerceIn(0, CUT_MS - 1)
    val hit = stops.binarySearch(at)
    val insertion = if (hit < 0) -hit - 1 else hit
    val next = if (forward) insertion + if (hit >= 0) 1 else 0 else insertion - 1
    return stops[next.coerceIn(stops.indices)]
}

internal data class MediaFrames(
    val stops: IntArray = intArrayOf(),
    val poster: Bitmap? = null,
    val strip: List<Bitmap?> = emptyList()
)

private fun MediaMetadataRetriever.scaled(atUs: Long, width: Int): Bitmap? {
    val height = width * 9 / 16
    if (Build.VERSION.SDK_INT >= 27)
        return getScaledFrameAtTime(atUs, MediaMetadataRetriever.OPTION_CLOSEST, width, height)
    val full = getFrameAtTime(atUs, MediaMetadataRetriever.OPTION_CLOSEST) ?: return null
    val scale = min(1.0, min(width.toDouble()/full.width, height.toDouble()/full.height))
    val small = Bitmap.createScaledBitmap(full, max(1,(full.width*scale).roundToInt()), max(1,(full.height*scale).roundToInt()), true)
    if (small !== full) full.recycle()
    return small
}

internal fun readStill(context: Context, view: ViewAngle, at: Int): Bitmap? {
    val r = MediaMetadataRetriever()
    try {
        r.setDataSource(context, view.uri)
        return r.scaled((view.startMs + at) * 1000L, 800)
    } catch (_: Exception) { return null }
    finally { r.release() }
}

internal fun readFrames(context: Context, view: ViewAngle, check: () -> Unit): MediaFrames {
    val samples = mutableListOf<Long>()
    val end = (view.startMs + CUT_MS) * 1000L
    val extractor = MediaExtractor()
    try {
        extractor.setDataSource(context, view.uri, emptyMap())
        val track = (0 until extractor.trackCount).firstOrNull {
            extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
        }
        if (track != null) {
            extractor.selectTrack(track)
            extractor.seekTo(view.startMs * 1000L, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            // Allow reordered samples at the end of the window.
            var read = 0
            while (extractor.sampleTime in 0 until end + 1_000_000L && read++ < 60_000) {
                if (read % 64 == 0) check()
                samples.add(extractor.sampleTime)
                if (!extractor.advance()) break
            }
        }
    } catch (e: kotlinx.coroutines.CancellationException) { throw e }
    catch (_: Exception) { /* Containers without an index can still play. */ }
    finally { extractor.release() }
    val stops = frameStops(samples, view.startMs)
    val retriever = MediaMetadataRetriever()
    try {
        retriever.setDataSource(context, view.uri)
        fun frame(ms: Int, width: Int): Bitmap? {
            check()
            val us = (view.startMs + ms) * 1000L
            return retriever.scaled(us, width)
        }
        return MediaFrames(stops, frame(0, 800), (0 until 6).map { frame((it * 2 + 1) * CUT_MS / 12, 144) })
    } catch (e: kotlinx.coroutines.CancellationException) { throw e }
    catch (_: Exception) { return MediaFrames(stops) }
    finally { retriever.release() }
}
