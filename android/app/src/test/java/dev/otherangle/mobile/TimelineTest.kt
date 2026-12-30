package dev.otherangle.mobile

import org.junit.Assert.*
import org.junit.Test

class TimelineTest {
    @Test fun frameStepsFollowSampleTimesAcrossAnUnalignedCut() {
        val stops=frameStops(listOf(7_300_000,7_366_667,7_333_333,7_400_000,7_400_000,12_340_000),7340)
        assertArrayEquals(intArrayOf(0,27,60),stops)
        assertEquals(27,adjacentFrame(stops,0,true))
        assertEquals(60,adjacentFrame(stops,28,true))
        assertEquals(27,adjacentFrame(stops,59,false))
        assertEquals(0,adjacentFrame(stops,0,false))
        assertEquals(60,adjacentFrame(stops,5000,false))
    }

    @Test fun timeFallbackAndDisplayHaveMillisecondResolution() {
        assertEquals(0,adjacentFrame(intArrayOf(),20,false))
        assertEquals(4999,adjacentFrame(intArrayOf(0),4970,true))
        assertEquals("00:07.340",timecode(7340))
        assertEquals("01:00.001",timecode(60001))
    }
}
