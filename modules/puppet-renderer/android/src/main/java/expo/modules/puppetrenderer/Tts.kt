package expo.modules.puppetrenderer

import android.content.Context
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.io.RandomAccessFile
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Free, on-device voices. Each character gets its own pitch / speed / voice. */
class Tts(context: Context, language: String) {
  private val ready = CountDownLatch(1)
  private var ok = false
  private val tts: TextToSpeech = TextToSpeech(context.applicationContext) { status ->
    ok = status == TextToSpeech.SUCCESS
    ready.countDown()
  }
  private val locale: Locale

  init {
    ready.await(15, TimeUnit.SECONDS)
    if (!ok) throw IllegalStateException("Text-to-speech is not available on this phone")
    val parts = language.split("-", "_")
    locale = if (parts.size >= 2) Locale(parts[0], parts[1]) else Locale(parts[0])
    val r = tts.setLanguage(locale)
    if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.US)
  }

  fun voices(): List<Pair<String, String>> =
    (tts.voices ?: emptySet()).filter { !it.isNetworkConnectionRequired }
      .map { it.name to it.locale.toLanguageTag() }.sortedBy { it.first }

  /** Speak [text] into a WAV file and return its mono samples at 44.1 kHz. */
  fun synth(text: String, voice: VoiceSpec, cacheDir: File, id: String): FloatArray {
    if (text.isBlank()) return FloatArray(0)
    voice.voiceName?.let { name -> tts.voices?.firstOrNull { it.name == name }?.let { tts.voice = it } }
    tts.setPitch(voice.pitch)
    tts.setSpeechRate(voice.rate)
    val out = File(cacheDir, "tts_$id.wav")
    val done = CountDownLatch(1)
    var failed = false
    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(utteranceId: String?) {}
      override fun onDone(utteranceId: String?) { done.countDown() }
      @Deprecated("Deprecated in Java")
      override fun onError(utteranceId: String?) { failed = true; done.countDown() }
      override fun onError(utteranceId: String?, errorCode: Int) { failed = true; done.countDown() }
    })
    tts.synthesizeToFile(text, Bundle(), out, id)
    done.await(60, TimeUnit.SECONDS)
    if (failed || !out.exists()) return FloatArray(0)
    return try { readWav(out) } finally { out.delete() }
  }

  fun shutdown() = tts.shutdown()

  companion object {
    const val SR = 44100

    fun readWav(f: File): FloatArray {
      RandomAccessFile(f, "r").use { raf ->
        val bytes = ByteArray(raf.length().toInt()); raf.readFully(bytes)
        fun i32(p: Int) = (bytes[p].toInt() and 255) or ((bytes[p + 1].toInt() and 255) shl 8) or
          ((bytes[p + 2].toInt() and 255) shl 16) or ((bytes[p + 3].toInt() and 255) shl 24)
        fun i16(p: Int) = (bytes[p].toInt() and 255) or ((bytes[p + 1].toInt() and 255) shl 8)
        var p = 12
        var rate = 22050; var ch = 1; var bits = 16
        var dataStart = -1; var dataLen = 0
        while (p + 8 <= bytes.size) {
          val id = String(bytes, p, 4, Charsets.US_ASCII)
          val len = i32(p + 4)
          if (id == "fmt ") { ch = i16(p + 10); rate = i32(p + 12); bits = i16(p + 22) }
          if (id == "data") {
            dataStart = p + 8
            dataLen = if (len <= 0 || dataStart + len > bytes.size) bytes.size - dataStart else len
            break
          }
          p += 8 + len + (len and 1)
        }
        if (dataStart < 0 || bits != 16) return FloatArray(0)
        val frames = dataLen / (2 * ch)
        val src = FloatArray(frames) { k ->
          var s = 0f
          for (c in 0 until ch) s += (i16(dataStart + (k * ch + c) * 2).toShort()) / 32768f
          s / ch
        }
        return resample(src, rate, SR)
      }
    }

    fun resample(src: FloatArray, from: Int, to: Int): FloatArray {
      if (from == to || src.isEmpty()) return src
      val n = (src.size.toLong() * to / from).toInt()
      val ratio = from.toDouble() / to
      return FloatArray(n) { i ->
        val x = i * ratio; val k = x.toInt(); val f = (x - k).toFloat()
        val a = src[minOf(k, src.size - 1)]; val b = src[minOf(k + 1, src.size - 1)]
        a + (b - a) * f
      }
    }
  }
}
