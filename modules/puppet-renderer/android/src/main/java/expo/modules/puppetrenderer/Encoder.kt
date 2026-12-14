package expo.modules.puppetrenderer

import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import java.nio.ByteBuffer

/**
 * Encodes frames (software-drawn Bitmaps) to H.264 and a mono PCM track to AAC, into one MP4.
 * Frames are fed as YUV with exact timestamps, so timing never drifts.
 */
class Encoder(private val path: String, private val w: Int, private val h: Int, private val fps: Int) {
  private class Sample(val data: ByteArray, val ptsUs: Long, val flags: Int)

  private val muxer = MediaMuxer(path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
  private var audioFormat: MediaFormat? = null
  private val audioSamples = ArrayList<Sample>()
  private lateinit var video: MediaCodec
  private var videoTrack = -1
  private var started = false
  private val info = MediaCodec.BufferInfo()
  private var frameIndex = 0L
  private val argb = IntArray(w * h)
  private val yRow = ByteArray(w)

  /** Step 1: encode the whole soundtrack to AAC and keep it in memory until the muxer starts. */
  fun encodeAudio(pcm: FloatArray) = encodeAudioStream(pcm.size) { start, out, n -> System.arraycopy(pcm, start, out, 0, n) }

  /**
   * Streaming version for long videos: [fill] writes samples start..start+n into out[0..n),
   * so the whole soundtrack never has to sit in memory as floats.
   */
  fun encodeAudioStream(total: Int, fill: (Int, FloatArray, Int) -> Unit) {
    val tmp = FloatArray(4096)
    val fmt = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, Tts.SR, 1).apply {
      setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      setInteger(MediaFormat.KEY_BIT_RATE, 128_000)
      setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
    }
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
    codec.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    codec.start()
    var pos = 0
    var inputDone = false
    var outputDone = false
    val chunk = 4096
    while (!outputDone) {
      if (!inputDone) {
        val idx = codec.dequeueInputBuffer(10_000)
        if (idx >= 0) {
          val buf = codec.getInputBuffer(idx)!!
          buf.clear()
          val n = minOf(chunk, total - pos, buf.capacity() / 2)
          val ptsUs = pos * 1_000_000L / Tts.SR
          if (n <= 0) {
            codec.queueInputBuffer(idx, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            inputDone = true
          } else {
            fill(pos, tmp, n)
            for (i in 0 until n) {
              val s = (tmp[i].coerceIn(-1f, 1f) * 32767).toInt()
              buf.put((s and 255).toByte()); buf.put(((s shr 8) and 255).toByte())
            }
            codec.queueInputBuffer(idx, 0, n * 2, ptsUs, 0)
            pos += n
          }
        }
      }
      val o = codec.dequeueOutputBuffer(info, 10_000)
      when {
        o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> audioFormat = codec.outputFormat
        o >= 0 -> {
          if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0 && info.size > 0) {
            val b = codec.getOutputBuffer(o)!!
            val bytes = ByteArray(info.size); b.position(info.offset); b.get(bytes)
            audioSamples.add(Sample(bytes, info.presentationTimeUs, info.flags))
          }
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
          codec.releaseOutputBuffer(o, false)
        }
      }
    }
    codec.stop(); codec.release()
  }

  /** Step 2: start the video encoder. */
  fun startVideo(bitrate: Int) {
    val fmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
      setInteger(MediaFormat.KEY_FRAME_RATE, fps)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
    }
    video = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    video.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    video.start()
  }

  /** Step 3: one call per frame. */
  fun addFrame(bmp: Bitmap) {
    var idx: Int
    do { idx = video.dequeueInputBuffer(10_000); if (idx < 0) drain(false) } while (idx < 0)
    val img = video.getInputImage(idx)!!
    bmp.getPixels(argb, 0, w, 0, 0, w, h)
    val yp = img.planes[0]; val up = img.planes[1]; val vp = img.planes[2]
    val yBuf = yp.buffer; val uBuf = up.buffer; val vBuf = vp.buffer
    for (y in 0 until h) {
      val row = y * w
      for (x in 0 until w) {
        val c = argb[row + x]
        val r = (c shr 16) and 255; val g = (c shr 8) and 255; val b = c and 255
        yRow[x] = (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte()
      }
      if (yp.pixelStride == 1) { yBuf.position(y * yp.rowStride); yBuf.put(yRow, 0, w) }
      else for (x in 0 until w) yBuf.put(y * yp.rowStride + x * yp.pixelStride, yRow[x])
    }
    for (y in 0 until h / 2) {
      for (x in 0 until w / 2) {
        val c = argb[(y * 2) * w + x * 2]
        val r = (c shr 16) and 255; val g = (c shr 8) and 255; val b = c and 255
        val u = (((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128).toByte()
        val v = (((112 * r - 94 * g - 18 * b + 128) shr 8) + 128).toByte()
        uBuf.put(y * up.rowStride + x * up.pixelStride, u)
        vBuf.put(y * vp.rowStride + x * vp.pixelStride, v)
      }
    }
    val pts = frameIndex * 1_000_000L / fps
    video.queueInputBuffer(idx, 0, w * h * 3 / 2, pts, 0)
    frameIndex++
    drain(false)
  }

  private fun startMuxer() {
    videoTrack = muxer.addTrack(video.outputFormat)
    val at = audioFormat?.let { muxer.addTrack(it) } ?: -1
    muxer.start(); started = true
    if (at >= 0) {
      val bi = MediaCodec.BufferInfo()
      for (s in audioSamples) {
        bi.set(0, s.data.size, s.ptsUs, s.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM.inv())
        muxer.writeSampleData(at, ByteBuffer.wrap(s.data), bi)
      }
    }
    audioSamples.clear()
  }

  private fun drain(endOfStream: Boolean) {
    while (true) {
      val o = video.dequeueOutputBuffer(info, if (endOfStream) 10_000 else 0)
      if (o == MediaCodec.INFO_TRY_AGAIN_LATER) { if (!endOfStream) return else continue }
      if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { startMuxer(); continue }
      if (o < 0) continue
      val buf = video.getOutputBuffer(o)!!
      if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
      if (info.size > 0 && started) {
        buf.position(info.offset); buf.limit(info.offset + info.size)
        muxer.writeSampleData(videoTrack, buf, info)
      }
      val eos = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
      video.releaseOutputBuffer(o, false)
      if (eos) return
    }
  }

  /** Step 4: flush and close the file. */
  fun finish() {
    var idx: Int
    do { idx = video.dequeueInputBuffer(10_000); if (idx < 0) drain(false) } while (idx < 0)
    video.queueInputBuffer(idx, 0, 0, frameIndex * 1_000_000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
    drain(true)
    video.stop(); video.release()
    if (started) muxer.stop()
    muxer.release()
  }

  fun abort() {
    try { video.release() } catch (_: Exception) {}
    try { muxer.release() } catch (_: Exception) {}
  }
}
