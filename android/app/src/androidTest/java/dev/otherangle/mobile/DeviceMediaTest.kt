package dev.otherangle.mobile

import android.graphics.Color
import android.media.MediaExtractor
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.media3.common.util.UnstableApi
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * Source video is red before 2.4 s, green within [2.4, 7.4), and blue afterwards.
 * Only one input keyframe exists. Frame-by-frame checks expose accidental preroll.
 */
@UnstableApi
@RunWith(AndroidJUnit4::class)
@SdkSuppress(minSdkVersion = 28)
class DeviceMediaTest {
    @Test fun packagedArtemisDemoOnPlatformDecoder() {
        val ctx = InstrumentationRegistry.getInstrumentation().targetContext
        val files = listOf("launch_a", "launch_b").map { name ->
            File.createTempFile(name, ".mp4",ctx.cacheDir).also { target ->
                val res = ctx.resources.getIdentifier(name, "raw", ctx.packageName)
                ctx.resources.openRawResource(res).use { input -> target.outputStream().use { input.copyTo(it) } }
            }
        }
        try {
            val a = LocalMedia.inspect(ctx,Uri.fromFile(files[0]))
            val b = LocalMedia.inspect(ctx,Uri.fromFile(files[1]))
            assertTrue(LocalMedia.hasAudibleExcerpt(ctx, a.uri, 0) {})
            assertTrue(LocalMedia.hasAudibleExcerpt(ctx, b.uri, 0) {})
            assertTrue(LocalMedia.hasAudibleExcerpt(ctx, b.uri, 7340) {})
            val target = LocalMedia.decode(ctx,b.uri,0,b.durationMs) {}
            for (start in listOf(0,200)) {
                val packet = AudioMatch.packet(LocalMedia.decode(ctx,a.uri,start,5000) {})
                val candidates = AudioMatch.candidates(packet,target,0)
                val result = AudioMatch.decide(packet,candidates)
                assertEquals(AudioMatch.Verdict.FOUND,result.verdict)
                assertTrue(kotlin.math.abs(result.options.first().startMs - (7340 + start)) <= 60)
            }
        } finally { files.forEach { it.delete() } }
    }

    @Test fun matchExportAndCheckEveryFrame() = runBlocking {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val assets = instrumentation.context.assets
        val source = File.createTempFile("device-fixture-", ".mp4", context.cacheDir)
        val output = File.createTempFile("approved-", ".mp4", context.cacheDir)
        try {
            assets.open("boundary.mp4").use { input -> source.outputStream().use { input.copyTo(it) } }
            val pack = assets.open("seed.angle").use { it.readBytes() }
            val rec = Recording(Uri.fromFile(source), "boundary.mp4", 10_000)
            val film=readFrames(context, ViewAngle(rec.uri,2400,"Boundary cut")) {}
            assertTrue("The VFR index must expose real source sample times", film.stops.size >= 124)
            assertEquals(40, adjacentFrame(film.stops,0,true))
            assertEquals(6, film.strip.size)
            for (image in film.strip) {
                val frame=requireNotNull(image)
                val color=frame.getPixel(frame.width / 2, frame.height / 2)
                assertTrue(Color.green(color) > Color.red(color) + 35 && Color.green(color) > Color.blue(color) + 35)
            }
            val pcm = LocalMedia.decode(context, rec.uri, 0, 10_000) {}
            val match = AudioMatch.decide(pack, AudioMatch.candidates(pack, pcm, 0))
            assertEquals(AudioMatch.Verdict.FOUND, match.verdict)
            assertTrue(kotlin.math.abs(match.options.first().startMs - 2400) <= 60)
            Excerpt.render(context, rec, 2400, output)
            assertFalse(LocalMedia.hasAudibleExcerpt(context, Uri.fromFile(output), 0) {})
            val ex = MediaExtractor()
            try { ex.setDataSource(output.absolutePath); assertEquals(1, ex.trackCount) }
            finally { ex.release() }
            val m = MediaMetadataRetriever()
            try {
                m.setDataSource(output.absolutePath)
                assertNull(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_LOCATION))
                assertNull(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE))
                assertNull(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO))
                val duration = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)!!.toLong()
                assertTrue("duration $duration", duration in 4960L..5040L)
                val frames = m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)!!.toInt()
                assertTrue("frames $frames", frames in 124..126)
                for (i in 0 until frames) {
                    val b = requireNotNull(m.getFrameAtIndex(i))
                    val pix = b.getPixel(b.width / 2, b.height / 2)
                    assertTrue("Out-of-range frame at $i", Color.green(pix) > Color.red(pix) + 35 && Color.green(pix) > Color.blue(pix) + 35)
                    b.recycle()
                }
            } finally { m.release() }
        } finally { source.delete(); output.delete() }
    }
}
