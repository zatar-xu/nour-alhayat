package com.personal.nouralhayat.audio

import java.nio.ByteBuffer

/** JNI entry point used by the local RNTP Media3 PCM processor. */
object NourPcmBridge {
  init { System.loadLibrary("appmodules") }

  @JvmStatic
  external fun processPcm16(buffer: ByteBuffer, bytes: Int, channels: Int, sampleRate: Int): Boolean

  @JvmStatic
  external fun processPcmFloat(buffer: ByteBuffer, bytes: Int, channels: Int, sampleRate: Int): Boolean

  @JvmStatic
  external fun configurePcm(channels: Int, sampleRate: Int)
}
