package dev.otherangle.mobile

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.*

class AudibleWindowTest {
    private fun measure(make: (Int, Int) -> Float): AudibleWindow {
        val meter=AudibleWindow(48_000,2)
        repeat(4800) { i -> repeat(2) { c -> meter.add(c,make(i,c)) } }
        return meter
    }
    @Test fun digitalSilenceConstantOffsetAndQuantizationNoiseStaySilent() {
        assertFalse(measure { _,_ -> 0f }.audible)
        assertFalse(measure { _,_ -> .2f }.audible)
        assertFalse(measure { i,_ -> if (i%2==0) 1f/32768 else -1f/32768 }.audible)
    }
    @Test fun oppositeStereoChannelsHighFrequencyAndSingleChannelCuesAreAudible() {
        val pitch=2*PI*9000/48000
        assertTrue(measure { i,c -> (.04*sin(i*pitch)*(if(c==0) 1 else -1)).toFloat() }.audible)
        assertTrue(measure { i,c -> if(c==0) 0f else (.02*sin(i*pitch)).toFloat() }.audible)
    }
}
