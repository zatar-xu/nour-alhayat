/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.models

import kotlinx.serialization.Serializable

@Serializable
enum class TaskRemovedBehavior {
  CONTINUE,
  STOP,
}
