package dev.otherangle.mobile

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

class AudioMatchTest {
    private val dir = File(requireNotNull(System.getProperty("angle.vectors")))
    private fun pcm(name: String): FloatArray {
        val b = ByteBuffer.wrap(File(dir, name).readBytes()).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        return FloatArray(b.remaining()) { b.get() / 32768f }
    }
    private fun fixture() = File(dir, "seed.angle").readBytes()
    @Test fun packetMatchesPortableReferenceByteForByte() {
        assertArrayEquals(fixture(), AudioMatch.packet(pcm("seed.pcm")))
    }
    @Test fun crossDeviceOffsetAndScore() {
        val result = AudioMatch.decide(fixture(), AudioMatch.candidates(fixture(), pcm("target.pcm"), 6))
        assertEquals(AudioMatch.Verdict.FOUND, result.verdict)
        val top = result.options.first()
        assertEquals(6, top.source); assertEquals(2400, top.startMs)
        assertEquals(.782785, top.score, .00001)
    }
    @Test fun repeatsInsideClipAndAcrossFilesNeedChoice() {
        val p = fixture()
        val recording = pcm("target.pcm")
        val duplicate = AudioMatch.candidates(p, recording + recording, 0)
        assertEquals(AudioMatch.Verdict.AMBIGUOUS, AudioMatch.decide(p, duplicate).verdict)
        assertEquals(setOf(2400,12400), duplicate.map { it.startMs }.toSet())
        val both = AudioMatch.candidates(p, recording, 0) + AudioMatch.candidates(p, recording, 1)
        assertEquals(AudioMatch.Verdict.AMBIGUOUS, AudioMatch.decide(p, both).verdict)
    }
    @Test fun silenceAndMalformedPacketsAreRejected() {
        val quiet = FloatArray(AudioMatch.SAMPLES)
        val p = AudioMatch.packet(quiet)
        assertFalse(AudioMatch.usable(p))
        assertEquals(AudioMatch.Verdict.ABSENT, AudioMatch.decide(p, AudioMatch.candidates(p, quiet, 0)).verdict)
        assertEquals(AudioMatch.Verdict.ABSENT, AudioMatch.decide(fixture(), AudioMatch.candidates(fixture(), quiet, 0)).verdict)
        for (invalid in listOf(ByteArray(7000), fixture().also { it[4]=0 })) assertThrows(IllegalArgumentException::class.java) {
            AudioMatch.validate(invalid)
        }
    }
}
