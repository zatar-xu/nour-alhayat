package com.doublesymmetry.trackplayer

import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.C
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Real Media3 PCM boundary processor used by the local RNTP fork. */
internal class NourPcmBridgeAudioProcessor : AudioProcessor {
  private var format = AudioProcessor.AudioFormat.NOT_SET
  private var output = EMPTY_BUFFER
  private var work = EMPTY_BUFFER
  private var recycled = EMPTY_BUFFER
  private var inputEnded = false
  private var previousSample = 0
  private val appBridge16 = runCatching {
    Class.forName("com.personal.nouralhayat.audio.NourPcmBridge")
      .getMethod("processPcm16", ByteBuffer::class.java, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
  }.getOrNull()
  private val appBridgeFloat = runCatching {
    Class.forName("com.personal.nouralhayat.audio.NourPcmBridge")
      .getMethod("processPcmFloat", ByteBuffer::class.java, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
  }.getOrNull()
  private val appConfigure = runCatching {
    Class.forName("com.personal.nouralhayat.audio.NourPcmBridge").getMethod(
      "configurePcm", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
  }.getOrNull()
  private val appBridgeTarget = runCatching { Class.forName("com.personal.nouralhayat.audio.NourPcmBridge").getField("INSTANCE").get(null) }.getOrNull()

  override fun configure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
    if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT && inputAudioFormat.encoding != C.ENCODING_PCM_FLOAT) {
      format = AudioProcessor.AudioFormat.NOT_SET
      return format
    }
    format = inputAudioFormat
    val bytesPerSample = if (inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT) 4 else 2
    val capacity = (8192 * inputAudioFormat.channelCount * bytesPerSample).coerceAtLeast(4096)
    output = ByteBuffer.allocateDirect(capacity).order(ByteOrder.nativeOrder()).also { it.limit(0) }
    work = ByteBuffer.allocateDirect(capacity).order(ByteOrder.nativeOrder()).also { it.limit(0) }
    recycled = ByteBuffer.allocateDirect(capacity).order(ByteOrder.nativeOrder()).also { it.limit(0) }
    appConfigure?.let { method -> appBridgeTarget?.let { target ->
      runCatching { method.invoke(target, inputAudioFormat.channelCount, inputAudioFormat.sampleRate) }
    } }
    return inputAudioFormat
  }

  override fun isActive(): Boolean = format != AudioProcessor.AudioFormat.NOT_SET

  override fun queueInput(input: ByteBuffer) {
    val bytes = input.remaining()
    if (work.capacity() < bytes) {
      work = ByteBuffer.allocateDirect(bytes).order(ByteOrder.nativeOrder())
    }
    work.clear()
    if (format.encoding == C.ENCODING_PCM_FLOAT) {
      while (input.hasRemaining()) work.put(input.get())
      work.flip()
      appBridgeFloat?.let { method -> appBridgeTarget?.let { target ->
        runCatching { method.invoke(target, work, work.remaining(), format.channelCount, format.sampleRate) }
      } }
    } else {
      val pcm = input.order(ByteOrder.LITTLE_ENDIAN)
      while (pcm.remaining() >= 2) {
        val value = pcm.short.toInt()
        // Bounded single-sample de-click at the actual PCM boundary.
        val sample = if (kDeClick && kotlin.math.abs(value - previousSample) > kClickThreshold) {
          (value + previousSample) / 2
        } else {
          value
        }
        work.putShort(sample.toShort())
        previousSample = sample
      }
      work.flip()
      appBridge16?.let { method -> appBridgeTarget?.let { target ->
        runCatching { method.invoke(target, work, work.remaining(), format.channelCount, format.sampleRate) }
      } }
    }
    val completed = work
    work = recycled
    recycled = output
    output = completed
  }

  override fun queueEndOfStream() {
    inputEnded = true
  }

  override fun getOutput(): ByteBuffer {
    val result = output
    output = EMPTY_BUFFER
    recycled = result
    return result
  }

  override fun isEnded(): Boolean = inputEnded && !output.hasRemaining()

  override fun flush() {
    output.clear()
    output.limit(0)
    work.clear()
    work.limit(0)
    recycled.clear()
    recycled.limit(0)
    inputEnded = false
    previousSample = 0
  }

  override fun reset() {
    flush()
    format = AudioProcessor.AudioFormat.NOT_SET
  }

  private companion object {
    const val kDeClick = true
    const val kClickThreshold = 30_000
    val EMPTY_BUFFER = ByteBuffer.allocateDirect(0).order(ByteOrder.nativeOrder())
  }
}
