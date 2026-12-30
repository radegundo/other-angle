package dev.otherangle.mobile

import android.media.AudioFormat
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowMediaCodec
import org.robolectric.shadows.ShadowMediaExtractor
import org.robolectric.shadows.util.DataSource
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

@Implements(MediaExtractor::class)
class SingleBufferExtractor : ShadowMediaExtractor() {
    // All PCM frames in this fixture belong to one packet, starting at zero.
    @Implementation protected fun getSampleTime(): Long = 0L
}

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34],shadows=[SingleBufferExtractor::class])
class LocalSoundTest {
    @Test(timeout=20_000) fun probeMeasuresActualOriginalChannelsOnlyInsideTheSelectedWindow() {
        val ctx=RuntimeEnvironment.getApplication()
        val deadline=System.nanoTime()+10_000_000_000L
        val checkProgress = { check(System.nanoTime()<deadline) { "Mock decoder did not finish its packet." } }
        val rate=48000
        val frames=2400
        val bytes=frames*4
        val format=MediaFormat.createAudioFormat("audio/raw",rate,2).apply {
            setInteger(MediaFormat.KEY_PCM_ENCODING,AudioFormat.ENCODING_PCM_16BIT)
        }
        ShadowMediaCodec.addDecoder("audio/raw",ShadowMediaCodec.CodecConfig(bytes,bytes) { input, output -> output.put(input) })
        fun input(name: String, audible: Boolean): Uri {
            val uri=Uri.parse("content://fixture/$name")
            val buf=ByteBuffer.allocate(bytes).order(ByteOrder.nativeOrder())
            repeat(frames) { i ->
                val sample=if(audible) (2000*sin(i*2*PI*1000/rate)).roundToInt() else 0
                buf.putShort(sample.toShort()); buf.putShort((-sample).toShort())
            }
            ShadowMediaExtractor.addTrack(DataSource.toDataSource(ctx,uri,emptyMap()),format,buf.array())
            return uri
        }
        val sound=input("sound",true)
        val quiet=input("quiet",false)
        assertTrue(LocalMedia.decode(ctx,sound,0,5000,checkProgress).all { it==0f })
        assertTrue(LocalMedia.hasAudibleExcerpt(ctx,sound,0,checkProgress))
        assertFalse(LocalMedia.hasAudibleExcerpt(ctx,sound,100,checkProgress))
        assertFalse(LocalMedia.hasAudibleExcerpt(ctx,quiet,0,checkProgress))
        assertFalse(LocalMedia.hasAudibleExcerpt(ctx,Uri.parse("content://fixture/no-audio"),0,checkProgress))
    }
}
