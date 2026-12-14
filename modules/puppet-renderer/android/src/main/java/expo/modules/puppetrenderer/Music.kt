package expo.modules.puppetrenderer

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.sin

/** Original background music made from scratch, so there are never copyright claims. */
object Music {
  private data class Mood(val bpm: Double, val chords: List<DoubleArray>, val melody: DoubleArray, val strum: Boolean, val amp: Float)

  private val C = doubleArrayOf(261.6, 329.6, 392.0); private val G = doubleArrayOf(196.0, 246.9, 293.7)
  private val Am = doubleArrayOf(220.0, 261.6, 329.6); private val F = doubleArrayOf(174.6, 220.0, 261.6)
  private val Dm = doubleArrayOf(146.8, 174.6, 220.0); private val Bb = doubleArrayOf(233.1, 293.7, 349.2)
  private val E = doubleArrayOf(164.8, 207.7, 246.9)

  private fun mood(name: String) = when (name) {
    "calm" -> Mood(78.0, listOf(F, C, Dm, Bb), doubleArrayOf(523.3, 440.0, 392.0, 349.2, 392.0, 440.0, 349.2, 293.7), false, 0.7f)
    "adventure" -> Mood(128.0, listOf(Am, F, C, G), doubleArrayOf(659.3, 659.3, 784.0, 880.0, 784.0, 659.3, 587.3, 523.3), true, 1f)
    "spooky" -> Mood(88.0, listOf(Dm, Bb, Dm, E), doubleArrayOf(293.7, 349.2, 311.1, 293.7, 233.1, 220.0, 207.7, 220.0), false, 0.8f)
    "sleepy" -> Mood(66.0, listOf(C, Am, F, G), doubleArrayOf(392.0, 329.6, 261.6, 329.6, 293.7, 246.9, 196.0, 261.6), false, 0.55f)
    else -> Mood(112.0, listOf(C, Am, F, G), doubleArrayOf(659.3, 784.0, 880.0, 784.0, 659.3, 587.3, 523.3, 587.3,
      659.3, 587.3, 523.3, 440.0, 523.3, 587.3, 523.3, 392.0), true, 1f)
  }

  private fun pluck(buf: FloatArray, freq: Double, start: Double, dur: Double, amp: Float, decay: Double) {
    val sr = Tts.SR
    val s = (start * sr).toInt(); if (s >= buf.size) return
    val n = min((dur * sr).toInt(), buf.size - s)
    for (i in 0 until n) {
      val t = i.toDouble() / sr
      val env = exp(-t * decay) * min(1.0, t * 200)
      val v = sin(2 * PI * freq * t) + 0.4 * sin(4 * PI * freq * t) + 0.15 * sin(6 * PI * freq * t)
      buf[s + i] += (amp * env * v).toFloat()
    }
  }

  /** Each scene can switch mood; [sceneMoods] = (startSec, mood). */
  private val loops = HashMap<String, FloatArray>()

  /**
   * A seamless loop for one mood (32 beats, ~15-30 s). Long videos read the music from
   * these loops instead of rendering minutes of audio into memory.
   */
  fun loop(name: String): FloatArray = loops.getOrPut(name) {
    val m = mood(name)
    val len = 32 * 60.0 / m.bpm
    val raw = render(len + 2.0, listOf(0.0 to name))
    val n = (len * Tts.SR).toInt()
    val out = FloatArray(n) { raw[it] }
    for (i in n until raw.size) out[i - n] += raw[i]   // wrap the ringing tail to the start
    var peak = 1e-6f; for (v in out) peak = maxOf(peak, abs(v)); for (i in out.indices) out[i] /= peak
    out
  }

  fun render(totalSec: Double, sceneMoods: List<Pair<Double, String>>): FloatArray {
    val buf = FloatArray((totalSec * Tts.SR).toInt() + 1)
    var t = 0.0; var b = 0
    while (t < totalSec) {
      val name = sceneMoods.lastOrNull { it.first <= t }?.second ?: "happy"
      val m = mood(name)
      val beat = 60.0 / m.bpm
      val ch = m.chords[(b / 4) % m.chords.size]
      pluck(buf, ch[0] / 2, t, 1.3, 0.22f * m.amp, 4.0)
      if (m.strum) ch.forEachIndexed { k, f -> pluck(buf, f, t + 0.02 * k + if (b % 2 == 1) beat / 2 else 0.0, 0.6, 0.09f * m.amp, 4.5) }
      else if (b % 2 == 0) ch.forEachIndexed { k, f -> pluck(buf, f, t + 0.12 * k, 1.6, 0.06f * m.amp, 2.0) }
      if (b % 2 == 0) pluck(buf, m.melody[(b / 2) % m.melody.size], t, if (m.strum) 0.7 else 1.4, 0.10f * m.amp, if (m.strum) 4.5 else 2.2)
      t += beat; b++
    }
    var peak = 1e-6f; for (v in buf) peak = maxOf(peak, abs(v))
    for (i in buf.indices) buf[i] /= peak
    return buf
  }
}
