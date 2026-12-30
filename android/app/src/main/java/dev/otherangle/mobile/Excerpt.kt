package dev.otherangle.mobile

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Codec
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.ByteBuffer
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

@UnstableApi
object Excerpt {
    /** First render selected frames into a silent H.264 stream. Then create a new
     * container with an explicit track-format allowlist, omitting input tags. */
    suspend fun render(context: Context, recording: Recording, startMs: Int, output: File) {
        require(startMs >= 0 && startMs <= recording.durationMs - 5000)
        val working = File.createTempFile("encode-", ".mp4", context.cacheDir)
        try {
            withContext(Dispatchers.Main.immediate) {
                suspendCancellableCoroutine { continuation ->
                    val original = MediaItem.Builder().setUri(recording.uri).setClippingConfiguration(
                        MediaItem.ClippingConfiguration.Builder().setStartPositionMs(startMs.toLong())
                            .setEndPositionMs(startMs + 5000L).build()).build()
                    val item = EditedMediaItem.Builder(original).setRemoveAudio(true)
                        .setEffects(Effects(emptyList(), listOf(Presentation.createForHeight(720)))).build()
                    val delegate = DefaultEncoderFactory.Builder(context)
                        .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(3_000_000).build()).build()
                    val encoders = object : Codec.EncoderFactory by delegate {
                        override fun videoNeedsEncoding() = true
                    }
                    val transformer = Transformer.Builder(context).setVideoMimeType(MimeTypes.VIDEO_H264)
                        .setEncoderFactory(encoders).experimentalSetTrimOptimizationEnabled(false)
                        .addListener(object : Transformer.Listener {
                            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                                if (continuation.isActive) continuation.resume(Unit)
                            }
                            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                                if (continuation.isActive) continuation.resumeWithException(
                                    IllegalStateException("This phone could not encode the excerpt. Try another video.", exportException))
                            }
                        }).build()
                    continuation.invokeOnCancellation { Handler(Looper.getMainLooper()).post { transformer.cancel() } }
                    transformer.start(item, working.absolutePath)
                }
            }
            withContext(Dispatchers.IO) { scrub(working, output) }
        } catch (e: Throwable) { output.delete(); throw e }
        finally { working.delete() }
    }

    private fun scrub(input: File, output: File) {
        val ex = MediaExtractor()
        var mux: MediaMuxer? = null
        try {
            ex.setDataSource(input.absolutePath)
            require(ex.trackCount == 1) { "Unexpected tracks in the export." }
            val track = ex.getTrackFormat(0)
            require(track.getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_VIDEO_AVC)
            val fresh = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC,
                track.getInteger(MediaFormat.KEY_WIDTH), track.getInteger(MediaFormat.KEY_HEIGHT))
            for (key in listOf("csd-0", "csd-1")) fresh.setByteBuffer(key, requireNotNull(track.getByteBuffer(key)))
            for (key in listOf(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.KEY_COLOR_RANGE, MediaFormat.KEY_COLOR_TRANSFER)) {
                if (track.containsKey(key)) fresh.setInteger(key, track.getInteger(key))
            }
            val writer = MediaMuxer(output.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            mux = writer
            if (track.containsKey(MediaFormat.KEY_ROTATION)) writer.setOrientationHint(track.getInteger(MediaFormat.KEY_ROTATION))
            val dest = writer.addTrack(fresh)
            writer.start()
            ex.selectTrack(0)
            val data = ByteBuffer.allocateDirect(4 * 1024 * 1024)
            var count = 0
            val info = MediaCodec.BufferInfo()
            while (ex.sampleTime >= 0) {
                val pts = ex.sampleTime
                if (pts < 5_000_000L) {
                    data.clear()
                    val n = ex.readSampleData(data, 0)
                    require(n in 1..data.capacity()) { "Invalid video sample." }
                    val sync = ex.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0
                    if (count == 0) require(sync && pts < 250_000) { "The export did not begin with a clean first frame." }
                    info.set(0, n, pts, if (sync) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                    writer.writeSampleData(dest, data, info)
                    count++
                }
                ex.advance()
            }
            require(count > 0) { "No frames were exported." }
            info.set(0, 0, 5_000_000, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            writer.writeSampleData(dest, ByteBuffer.allocate(0), info)
            writer.stop()
        } finally { try { mux?.release() } finally { ex.release() } }
        require(output.length() in 1..33_554_432) { "The export exceeds the room limit." }
    }
}
