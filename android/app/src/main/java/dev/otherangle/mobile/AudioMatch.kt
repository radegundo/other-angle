package dev.otherangle.mobile

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

/** Portable OAF1 math. The input timeline is mono PCM sampled at exactly 8 kHz. */
object AudioMatch {
    const val RATE = 8000
    const val SAMPLES = RATE * 5
    const val BYTES = 7144
    private const val N = 512
    private const val HOP = 160
    private const val K = 32
    private const val EDGE = 12
    private const val FRAMES = 223
    private val hann = FloatArray(N) { (.5 - .5 * cos(2 * PI * it / (N - 1))).toFloat() }
    private val cosines = DoubleArray(N / 2) { cos(2 * PI * it / N) }
    private val sines = DoubleArray(N / 2) { -sin(2 * PI * it / N) }
    private val reverse = IntArray(N) { Integer.reverse(it) ushr 23 }
    private val hz = DoubleArray(K + 2) { 850 * (4450.0 / 850).pow(it.toDouble() / (K + 1)) - 700 }
    private val filters = Array(K) { k ->
        val weights = (0..N / 2).mapNotNull { bin ->
            val f = bin.toDouble() * RATE / N
            val v = min((f - hz[k]) / (hz[k + 1] - hz[k]), (hz[k + 2] - f) / (hz[k + 2] - hz[k + 1]))
            if (v > 0) bin to v else null
        }
        val sum = weights.sumOf { it.second }
        weights.map { (i, w) -> i to w / sum }
    }

    private fun features(pcm: FloatArray, check: () -> Unit): ByteArray {
        require(pcm.size >= SAMPLES) { "A recording needs at least five seconds of audio." }
        val frames = (pcm.size - N) / HOP + 1
        val logs = DoubleArray(frames * K)
        val re = DoubleArray(N)
        val im = DoubleArray(N)
        val power = DoubleArray(N / 2 + 1)
        for (frame in 0 until frames) {
            if (frame % 64 == 0) check()
            for (i in 0 until N) {
                re[reverse[i]] = pcm[frame * HOP + i].toDouble() * hann[i]
                im[i] = 0.0
            }
            var half = 1
            while (half < N) {
                val stride = N / (2 * half)
                var base = 0
                while (base < N) {
                    for (n in 0 until half) {
                        val i = base + n
                        val u = i + half
                        val k = n * stride
                        val dr = re[u] * cosines[k] - im[u] * sines[k]
                        val di = re[u] * sines[k] + im[u] * cosines[k]
                        re[u] = re[i] - dr
                        im[u] = im[i] - di
                        re[i] += dr
                        im[i] += di
                    }
                    base += 2 * half
                }
                half *= 2
            }
            for (i in power.indices) power[i] = re[i] * re[i] + im[i] * im[i]
            for (k in 0 until K) {
                var sum = 0.0
                for ((bin, weight) in filters[k]) sum += power[bin] * weight
                logs[frame * K + k] = ln(max(1e-10, sum))
            }
        }
        val result = ByteArray(logs.size)
        val row = DoubleArray(K)
        for (frame in 0 until frames) {
            var norm = 0.0
            for (k in 0 until K) {
                var fast = 0.0
                var slow = 0.0
                for (d in -12..12) {
                    val v = logs[(frame + d).coerceIn(0, frames - 1) * K + k]
                    slow += v
                    if (abs(d) <= 1) fast += v
                }
                row[k] = fast / 3 - slow / 25
                norm += row[k] * row[k]
            }
            norm = max(sqrt(norm), .35)
            for (k in 0 until K) result[frame * K + k] = (127 * row[k] / norm).roundToInt().toByte()
        }
        return result
    }

    fun packet(pcm: FloatArray): ByteArray {
        require(pcm.size == SAMPLES) { "Choose exactly five seconds." }
        val f = features(pcm) {}
        return ByteBuffer.allocate(BYTES).order(ByteOrder.LITTLE_ENDIAN)
            .put("OAF1".toByteArray(Charsets.US_ASCII)).putShort(FRAMES.toShort()).putShort(K.toShort())
            .put(f, EDGE * K, FRAMES * K).array()
    }

    fun validate(packet: ByteArray) {
        require(packet.size == BYTES && packet.copyOfRange(0, 8).contentEquals(
            byteArrayOf(79, 65, 70, 49, FRAMES.toByte(), 0, K.toByte(), 0)
        )) { "Choose a valid 7,144-byte .angle request." }
    }

    private fun vectors(features: ByteArray, offset: Int): Pair<FloatArray, Int> {
        val out = FloatArray(features.size - offset)
        var live = 0
        for (t in out.indices step K) {
            var squares = 0
            for (i in t until t + K) squares += features[offset + i] * features[offset + i]
            val norm = sqrt(squares.toDouble())
            if (norm < 25) continue
            live++
            for (i in t until t + K) out[i] = (features[offset + i] / norm).toFloat()
        }
        return out to live
    }

    fun usable(packet: ByteArray): Boolean {
        validate(packet)
        return vectors(packet, 8).second >= FRAMES / 2
    }

    data class Hit(val source: Int, val startMs: Int, val score: Double)
    enum class Verdict { FOUND, AMBIGUOUS, ABSENT }
    data class Result(val verdict: Verdict, val options: List<Hit>)

    fun candidates(packet: ByteArray, pcm: FloatArray, source: Int, check: () -> Unit = {}): List<Hit> {
        validate(packet)
        val query = vectors(packet, 8).first
        val recording = vectors(features(pcm, check), 0).first
        val last = (pcm.size - SAMPLES) / HOP
        val scores = DoubleArray(last + 1)
        var best = 0
        for (j in 0..last) {
            if (j % 32 == 0) check()
            var sum = 0.0
            val base = (j + EDGE) * K
            for (i in query.indices) sum += query[i].toDouble() * recording[base + i]
            scores[j] = sum / FRAMES
            if (scores[j] > scores[best]) best = j
        }
        val second = scores.indices.filter { abs(it - best) > 25 }.maxByOrNull { scores[it] }
        return listOfNotNull(best, second).map { Hit(source, it * 20, scores[it]) }
    }

    fun decide(packet: ByteArray, candidates: List<Hit>): Result {
        val top = candidates.sortedByDescending { it.score }.take(2)
        val best = top.firstOrNull()
        val second = top.getOrNull(1)
        val verdict = when {
            !usable(packet) || best == null || best.score < .25 -> Verdict.ABSENT
            second != null && best.score - second.score < .07 -> Verdict.AMBIGUOUS
            else -> Verdict.FOUND
        }
        return Result(verdict, top)
    }
}
