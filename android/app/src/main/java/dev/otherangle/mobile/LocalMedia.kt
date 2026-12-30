package dev.otherangle.mobile

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

data class Recording(val uri: Uri, val name: String, val durationMs: Int)

object LocalMedia {
    const val SEARCH_LIMIT_MS = 300_000
    fun inspect(context: Context, uri: Uri): Recording {
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(context, uri)
            val milliseconds = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                ?.toLongOrNull() ?: error("Cannot read the video's duration.")
            require(milliseconds in 5000..86_400_000) { "Choose a video at least five seconds long and under a day." }
            require(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO) == "yes") { "Choose a video recording." }
            val name = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null } ?: "Selected recording"
            return Recording(uri, name, milliseconds.toInt())
        } finally { retriever.release() }
    }

    /** Decode only the requested interval, using media PTS for alignment with video.
     * Downsample each interleaved buffer with a windowed low-pass kernel. Missing PTS
     * intervals remain silent; repeated/overlapping decoder frames replace the same bins. */
    fun decode(context: Context, uri: Uri, fromMs: Int, durationMs: Int, check: () -> Unit): FloatArray {
        require(durationMs in 5000..SEARCH_LIMIT_MS)
        val out = FloatArray(durationMs * 8)
        var kernel: PcmSampler? = null
        readPcm(context, uri, fromMs, durationMs, check) { data ->
            val mono = FloatArray(data.frames)
            for (i in mono.indices) {
                var sum = 0f
                repeat(data.channels) { sum += data.sample() }
                mono[i] = sum / data.channels
            }
            val sampler = kernel?.takeIf { it.rate == data.rate } ?: PcmSampler(data.rate).also { kernel = it }
            sampler.write(mono, data.offsetUs, out)
            false
        }
        return out
    }

    /** Test original channels before downmixing. Opposite-polarity stereo can be
     * clearly audible in headphones while cancelling entirely in the mono packet. */
    fun hasAudibleExcerpt(context: Context, uri: Uri, startMs: Int, check: () -> Unit): Boolean {
        var meter: AudibleWindow? = null
        var audible = false
        try {
            readPcm(context, uri, startMs, CUT_MS, check) { data ->
                val level = meter?.takeIf { it.rate == data.rate && it.channels == data.channels }
                    ?: AudibleWindow(data.rate, data.channels).also { meter = it }
                fun frameAt(us: Long) = ceil((us - data.offsetUs) * data.rate / 1_000_000.0).toInt().coerceIn(0,data.frames)
                val first = frameAt(0)
                val end = frameAt(CUT_MS * 1000L)
                data.skip(first)
                for (frame in first until end) {
                    for (ch in 0 until data.channels) level.add(ch, data.sample())
                    if (level.audible) { audible = true; break }
                }
                audible
            }
        } catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (_: Exception) { return false }
        return audible || meter?.present() == true
    }

    private class PcmBlock(private val data: ByteBuffer, val rate: Int, val channels: Int, val encoding: Int, val offsetUs: Long) {
        private val bytes = when(encoding) {
            AudioFormat.ENCODING_PCM_FLOAT, AudioFormat.ENCODING_PCM_32BIT -> 4
            AudioFormat.ENCODING_PCM_24BIT_PACKED -> 3
            AudioFormat.ENCODING_PCM_16BIT -> 2
            AudioFormat.ENCODING_PCM_8BIT -> 1
            else -> error("Unsupported audio sample encoding.")
        }
        val frames = data.remaining() / (channels * bytes)
        fun skip(frames: Int) { data.position(data.position() + frames * channels * bytes) }
        fun sample(): Float = when(encoding) {
            AudioFormat.ENCODING_PCM_FLOAT -> data.float
            AudioFormat.ENCODING_PCM_32BIT -> data.int / 2147483648f
            AudioFormat.ENCODING_PCM_24BIT_PACKED -> {
                val lo = data.get().toInt() and 255
                val mid = data.get().toInt() and 255
                (lo or (mid shl 8) or (data.get().toInt() shl 16)) / 8388608f
            }
            AudioFormat.ENCODING_PCM_8BIT -> ((data.get().toInt() and 255) - 128) / 128f
            else -> data.short / 32768f
        }
    }

    private fun readPcm(context: Context, uri: Uri, fromMs: Int, durationMs: Int, check: () -> Unit, consume: (PcmBlock) -> Boolean) {
        val startUs = fromMs * 1000L
        val endUs = startUs + durationMs * 1000L
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        try {
            extractor.setDataSource(context, uri, emptyMap())
            val track = (0 until extractor.trackCount).firstOrNull {
                extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
            } ?: error("This recording has no audio track.")
            val format = extractor.getTrackFormat(track)
            extractor.selectTrack(track)
            if (startUs > 0) extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            val codec = MediaCodec.createDecoderByType(requireNotNull(format.getString(MediaFormat.KEY_MIME)))
            decoder = codec
            codec.configure(format, null, null, 0)
            codec.start()
            var outputFormat = format
            var fed = false
            var complete = false
            var readFrames = 0
            val info = MediaCodec.BufferInfo()
            var lastProgress = android.os.SystemClock.elapsedRealtime()
            while (!complete) {
                check()
                check(android.os.SystemClock.elapsedRealtime() - lastProgress < 20_000) { "The phone's audio decoder stalled." }
                if (!fed) {
                    val idx = codec.dequeueInputBuffer(8000)
                    if (idx >= 0) {
                        val input = requireNotNull(codec.getInputBuffer(idx))
                        val pts = extractor.sampleTime
                        val n = if (pts < 0 || pts >= endUs + 100_000) -1 else extractor.readSampleData(input, 0)
                        fed = n < 0
                        codec.queueInputBuffer(idx, 0, max(0, n), max(0, pts),
                            if (fed) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
                        if (!fed) extractor.advance()
                        lastProgress = android.os.SystemClock.elapsedRealtime()
                    }
                }
                val idx = codec.dequeueOutputBuffer(info, 8000)
                if (idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) outputFormat = codec.outputFormat
                if (idx >= 0) {
                    try {
                        if (info.size > 0 && info.presentationTimeUs < endUs) {
                            val raw = requireNotNull(codec.getOutputBuffer(idx)).duplicate().order(ByteOrder.nativeOrder())
                            raw.position(info.offset)
                            raw.limit(info.offset + info.size)
                            val data = raw.slice().order(ByteOrder.nativeOrder())
                            val rate = outputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                            val channels = outputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                            val encoding = if (outputFormat.containsKey(MediaFormat.KEY_PCM_ENCODING))
                                outputFormat.getInteger(MediaFormat.KEY_PCM_ENCODING) else AudioFormat.ENCODING_PCM_16BIT
                            require(channels in 1..32 && rate in 6000..384000)
                            val pcm = PcmBlock(data, rate, channels, encoding, info.presentationTimeUs - startUs)
                            readFrames += pcm.frames
                            complete = consume(pcm)
                        }
                        complete = complete || info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0 || info.presentationTimeUs >= endUs
                    } finally { codec.releaseOutputBuffer(idx, false) }
                    lastProgress = android.os.SystemClock.elapsedRealtime()
                }
            }
            require(readFrames > 0) { "There is no readable audio in this portion of the video." }
        } finally {
            try { decoder?.release() } finally { extractor.release() }
        }
    }

    private class PcmSampler(val rate: Int) {
        private val half = (rate / 2000).coerceIn(8, 90)
        private val low = min(.49, 3760.0 / rate)
        private val taps = Array(64) { phase ->
            val h = DoubleArray(half * 2 + 1) { n ->
                val t = n - half - phase / 64.0
                val value = if (abs(t) < 1e-10) 2 * low else sin(2 * PI * low * t) / (PI * t)
                value * (.5 + .5 * cos(PI * t / (half + 1)))
            }
            val sum = h.sum()
            FloatArray(h.size) { (h[it] / sum).toFloat() }
        }
        fun write(mono: FloatArray, offsetUs: Long, out: FloatArray) {
            if (mono.isEmpty()) return
            val start = offsetUs * .008
            val stop = start + mono.size * 8000.0 / rate
            val begin = ceil(start - 1e-5).toInt().coerceIn(0, out.size)
            val end = ceil(stop - 1e-5).toInt().coerceIn(0, out.size)
            for (j in begin until end) {
                val pos = max(0.0, (j - start) * rate / 8000)
                val center = pos.toInt()
                val h = taps[((pos - center) * 64).toInt().coerceIn(0, 63)]
                var v = 0f
                for (i in h.indices) v += h[i] * mono[(center - half + i).coerceIn(0, mono.lastIndex)]
                out[j] = v
            }
        }
    }
}

/** A 20 ms window exceeds -60 dBFS AC RMS on at least one original channel. */
internal class AudibleWindow(val rate: Int, val channels: Int) {
    private val width = (rate / 50).coerceAtLeast(2)
    private val sums = DoubleArray(channels)
    private val squares = DoubleArray(channels)
    private var count = 0
    var audible = false
        private set

    fun add(channel: Int, sample: Float) {
        val value = if (sample.isFinite()) sample.toDouble() else 0.0
        sums[channel] += value
        squares[channel] += value * value
        if (channel == channels - 1 && ++count == width) {
            audible = audible || present()
            count = 0
            sums.fill(0.0)
            squares.fill(0.0)
        }
    }
    fun present(): Boolean = count >= 2 && sums.indices.any { ch ->
        squares[ch] / count - (sums[ch] / count).let { it * it } >= 0.000001
    }
}
