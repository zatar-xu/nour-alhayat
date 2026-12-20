/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import androidx.media3.common.Player

/**
 * Keeps the JS-facing position monotonic while Media3's live window slides.
 *
 * Media3 positions are relative to the current live window. During a stall the
 * raw value can therefore move backwards even though playback did not. Real
 * discontinuities explicitly replace the baseline through the reset hooks.
 */
internal class LivePositionGuard {
  private var lastPositionMs: Long? = null

  @Synchronized
  fun reportedPositionMs(player: Player): Long {
    val positionMs = player.currentPosition
    if (!player.isCurrentMediaItemLive) {
      lastPositionMs = null
      return positionMs
    }

    return maxOf(lastPositionMs ?: positionMs, positionMs).also {
      lastPositionMs = it
    }
  }

  fun onSeek(player: Player) = reset(player)

  fun onMediaItemTransition(player: Player) = reset(player)

  fun onPositionDiscontinuity(player: Player) = reset(player)

  /** Sets the current item and position as the new monotonic baseline. */
  @Synchronized
  private fun reset(player: Player) {
    if (player.isCurrentMediaItemLive) {
      lastPositionMs = player.currentPosition
    } else {
      lastPositionMs = null
    }
  }

  @Synchronized
  fun clear() {
    lastPositionMs = null
  }
}
