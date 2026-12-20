/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.models

import kotlinx.serialization.Serializable

@Serializable
enum class PlayerCommand(val value: String) {
  SEEK("seek"),
  PLAY_PAUSE("playPause"),
  NEXT("next"),
  PREVIOUS("previous"),
  STOP("stop"),
  SKIP_FORWARD("skipForward"),
  SKIP_BACKWARD("skipBackward"),
}
